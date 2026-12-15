// Promociones del negocio: alta, vigencia, catálogo, pedido y corte.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { crearRutas } = require("../../src/rutasMapa");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo } = require("../ayudantes/baseDatos");

const LUNES = new Date("2026-12-14T18:00:00Z");
const HOY = "2026-12-14";
const CASA = { latitud: 17.6795, longitud: -99.38 }; // 1.95 km: envío de $30

describe("promociones en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ahora;
  let restaurante;
  let repartidor;
  let ana;
  let casa;
  let barbacoa;
  let agua;
  let numero = 0;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await prisma.parametros.deleteMany();
    await sembrar(prisma);
    servidor = crearApp(prisma, { ahora: () => ahora, rutas: crearRutas({ modo: "linea" }) }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    ahora = LUNES;
    await limpiarTablas(prisma);
    const ejemplo = await crearPedidoEjemplo(prisma);
    ({ restaurante, repartidor } = ejemplo);
    await prisma.pedido.delete({ where: { id: ejemplo.pedido.id } });
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: true, abierto: true, latitud: "17.666000", longitud: "-99.380000" } });
    ana = await prisma.cliente.create({ data: { nombre: "Ana López", telefono: "7471112233" } });
    casa = await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: "Casa", direccion: "Calle 5", ...CASA } });
    barbacoa = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Barbacoa", precio: "300.00" } });
    agua = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Agua", precio: "15.50" } });
  });

  async function llamar(rol, id, metodo, ruta, cuerpo) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(await autorizar(prisma, rol, id)), "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  const negocio = (metodo, ruta, cuerpo, id = restaurante.id) => llamar("RESTAURANTE", id, metodo, `/restaurante${ruta}`, cuerpo);
  const reparto = (metodo, ruta, cuerpo) => llamar("REPARTIDOR", repartidor.id, metodo, `/repartidor${ruta}`, cuerpo);
  const comoAna = (metodo, ruta, cuerpo) => llamar("CLIENTE", ana.id, metodo, `/cliente/cuenta${ruta}`, cuerpo);
  const datos = (extra = {}) => ({ nombre: "Lunes de barbacoa", porcentaje: 20, inicio: HOY, fin: HOY, productoIds: [barbacoa.id], ...extra });
  const crear = (extra) => negocio("POST", "/promociones", datos(extra));
  const carrito = (cantidadAgua = 0) => ({
    restauranteId: restaurante.id,
    direccionId: casa.id,
    productos: [{ productoId: barbacoa.id, cantidad: 1 }, ...(cantidadAgua ? [{ productoId: agua.id, cantidad: cantidadAgua }] : [])],
  });
  const cotizar = async (cantidadAgua) => (await comoAna("POST", "/cotizar", carrito(cantidadAgua))).datos.cotizacion;
  const pedir = (extra = {}) => comoAna("POST", "/pedidos", { ...carrito(), idRegistro: `promo-${++numero}`, ...extra });
  const verNegocio = async () => (await (await fetch(`${base}/catalogo/negocios/${restaurante.id}`)).json()).negocio;

  test("$300 con 20%: cliente $285, repartidor paga $240, gana $37 y debe $8; corte del negocio $24", async () => {
    const alta = await crear();
    assert.equal(alta.status, 201);
    assert.deepEqual([alta.datos.promocion.estado, alta.datos.promocion.productos], ["VIGENTE", [{ id: barbacoa.id, nombre: "Barbacoa" }]]);

    const c = await cotizar();
    assert.deepEqual([c.montoComidaCentavos, c.descuentoCentavos, c.tarifaClienteCentavos, c.totalCentavos], [24000, 6000, 3000, 27500]);
    const { pedido } = (await pedir({ propinaCentavos: 1000, totalCentavos: 28500 })).datos;
    assert.deepEqual([pedido.montoComidaCentavos, pedido.descuentoCentavos, pedido.totalCentavos], [24000, 6000, 28500]);
    assert.deepEqual([pedido.productos[0].precioUnitarioCentavos, pedido.productos[0].precioListaCentavos], [24000, 30000]);

    // El pedido guarda su precio: pausar la promoción después no lo cambia.
    await negocio("PATCH", `/promociones/${alta.datos.promocion.id}`, { activa: false });
    assert.equal((await negocio("POST", `/pedidos/${pedido.id}/aceptar`, { minutos: 20 })).status, 200);
    const delNegocio = (await negocio("GET", `/pedidos/${pedido.id}`)).datos.pedido;
    assert.deepEqual([delNegocio.montoComidaCentavos, delNegocio.descuentoCentavos, delNegocio.comisionRestauranteCentavos], [24000, 6000, 2400]);

    assert.equal((await reparto("POST", `/pedidos/${pedido.id}/tomar`)).status, 200);
    const { claveEntrega } = await prisma.pedido.findUnique({ where: { id: pedido.id } });
    const cambio = { pedidoId: pedido.id, horaTelefono: LUNES.toISOString() };
    await reparto("POST", "/sincronizar", { cambios: [{ ...cambio, idCambio: "r", a: "RECOGIDO" }, { ...cambio, idCambio: "e", a: "ENTREGADO", claveEntrega }] });
    const cierre = (await reparto("GET", `/cierre?dia=${HOY}`)).datos;
    assert.deepEqual([cierre.efectivoAEntregar.centavos, cierre.ganancias.centavos, cierre.totalCobrado.centavos], [800, 3700, 28500]);
    const corte = (await negocio("GET", `/corte?semana=${HOY}`)).datos;
    assert.deepEqual([corte.comisionCentavos, corte.aPagarCentavos], [2400, 2400]);
  });

  test("el catálogo y la búsqueda muestran el precio rebajado, el original y el anuncio", async () => {
    assert.equal((await verNegocio()).promocion, null);
    await crear();
    const n = await verNegocio();
    assert.deepEqual(n.promocion, { porcentaje: 20, todoElMenu: false });
    const precios = (lista) => lista.map((p) => [p.nombre, p.precioCentavos, p.precioListaCentavos, p.descuentoPorcentaje]);
    assert.deepEqual(precios(n.secciones[0].productos), [["Agua", 1550, null, null], ["Barbacoa", 24000, 30000, 20]]);
    const { productos, negocios } = await (await fetch(`${base}/catalogo/buscar?q=barbacoa`)).json();
    assert.deepEqual([precios(productos), negocios], [[["Barbacoa", 24000, 30000, 20]], []]);
    assert.equal((await (await fetch(`${base}/catalogo/negocios`)).json()).negocios[0].promocion.porcentaje, 20);
    // Los pedidos que registra el negocio siguen con su precio normal.
    const menu = (await negocio("GET", "/menu")).datos.productos;
    assert.equal(menu.find((p) => p.id === barbacoa.id).precioCentavos, 30000);
    // Con su único producto desactivado, no se anuncia.
    await prisma.productoMenu.update({ where: { id: barbacoa.id }, data: { activo: false } });
    assert.equal((await verNegocio()).promocion, null);
  });

  test("no se acumulan, y el redondeo es por unidad", async () => {
    await crear({ porcentaje: 30 });
    await crear({ porcentaje: 15, todoElMenu: true, productoIds: [] });
    const c = await cotizar(3);
    // Barbacoa 30%: $210. Agua 15%: $15.50 → $13.17, tres veces.
    assert.deepEqual([c.montoComidaCentavos, c.descuentoCentavos], [21000 + 3 * 1317, 9000 + 3 * 233]);
  });

  test("vigencia por día de México: empieza a medianoche y el último día cuenta completo", async () => {
    await crear({ inicio: "2026-12-15", fin: "2026-12-16" });
    const monto = async (instante) => {
      ahora = new Date(instante);
      return (await cotizar()).montoComidaCentavos;
    };
    assert.equal(await monto("2026-12-15T05:59:00Z"), 30000, "14 de diciembre, 11:59 pm en México");
    assert.equal(await monto("2026-12-15T06:00:00Z"), 24000);
    assert.equal(await monto("2026-12-17T05:59:00Z"), 24000);
    assert.equal(await monto("2026-12-17T06:00:00Z"), 30000);
  });

  test("si la promoción vence entre cotizar y pedir, se avisa del total nuevo y no se crea", async () => {
    await crear();
    const { totalCentavos } = await cotizar();
    ahora = new Date("2026-12-15T18:00:00Z");
    const r = await pedir({ totalCentavos });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /El total cambió: ahora es de \$335\.00/);
    assert.equal(await prisma.pedido.count(), 0);
  });

  test("el pedido mínimo cuenta los precios sin descuento", async () => {
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { pedidoMinimo: "300.00" } });
    await crear();
    assert.equal((await cotizar()).faltaMinimoCentavos, 0);
    assert.equal((await pedir()).status, 201);
  });

  test("editar, pausar y activar; una terminada pide otra fecha", async () => {
    const { id } = (await crear()).datos.promocion;
    const cambiar = (cambios) => negocio("PATCH", `/promociones/${id}`, cambios);
    assert.equal((await cambiar({ activa: false })).datos.promocion.estado, "PAUSADA");
    const editada = (await cambiar({ activa: true, todoElMenu: true, porcentaje: 25 })).datos.promocion;
    assert.deepEqual([editada.estado, editada.porcentaje, editada.productos], ["VIGENTE", 25, []]);
    assert.equal((await cambiar({ todoElMenu: false })).status, 400, "sin productos elegidos");
    ahora = new Date("2026-12-20T18:00:00Z");
    assert.equal((await negocio("GET", "/promociones")).datos.promociones[0].estado, "TERMINADA");
    assert.equal((await cambiar({ activa: true })).status, 409);
    assert.equal((await cambiar({ fin: "2026-12-31" })).datos.promocion.estado, "VIGENTE");
    assert.equal(await prisma.auditoria.count({ where: { entidad: "Promocion", entidadId: String(id) } }), 4);
  });

  test("datos inválidos y negocios ajenos", async () => {
    for (const mal of [
      { nombre: " " }, { porcentaje: 4 }, { porcentaje: 71 }, { porcentaje: 12.5 }, { porcentaje: "20" }, { inicio: "14/12/2026" },
      { fin: "2026-12-13" }, { fin: "2028-12-14" }, { productoIds: [] }, { productoIds: ["1"] }, { todoElMenu: "si" }, { fin: undefined },
    ]) {
      assert.equal((await crear(mal)).status, 400, JSON.stringify(mal));
    }
    assert.equal((await crear({ inicio: "2026-12-01", fin: "2026-12-02" })).status, 409, "ya terminó");
    const otro = await prisma.restaurante.create({ data: { nombre: "Otra", direccion: "Centro 2", contacto: "555-0009" } });
    assert.equal((await negocio("POST", "/promociones", datos(), otro.id)).status, 404, "producto de otro negocio");
    const { id } = (await crear()).datos.promocion;
    assert.equal((await negocio("PATCH", `/promociones/${id}`, { activa: false }, otro.id)).status, 404);
    assert.deepEqual((await negocio("GET", "/promociones", undefined, otro.id)).datos.promociones, []);
    assert.equal((await fetch(`${base}/restaurante/promociones`)).status, 401);
  });
});
