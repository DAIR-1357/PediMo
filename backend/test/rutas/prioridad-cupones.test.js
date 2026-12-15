// Entrega prioritaria y cupones de Pedimo: de la app al cierre, la cuenta, el corte y el reporte.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { crearRutas } = require("../../src/rutasMapa");
const { crearPagos } = require("../../src/pagos");
const { crearSimulado } = require("../../src/pagos/simulado");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo } = require("../ayudantes/baseDatos");

const AHORA = new Date("2026-12-14T18:00:00Z");
const DIA = "2026-12-14";
const NEGOCIO = { latitud: "17.666000", longitud: "-99.380000" };
const CASA = { latitud: 17.6795, longitud: -99.38 }; // 1.95 km: envío de $30

describe("prioridad y cupones en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let simulado;
  let pagos;
  let restaurante;
  let repartidor;
  let ana;
  let carrito;
  let casa;
  let numero = 0;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    simulado = crearSimulado({ urlApp: "http://app" });
    pagos = crearPagos({ modo: "simulado" }, prisma, { procesador: simulado, registrarError: () => {} });
    servidor = crearApp(prisma, { ahora: () => AHORA, rutas: crearRutas({ modo: "linea" }), pagos }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  async function restaurarParametros() {
    await prisma.parametros.deleteMany();
    await sembrar(prisma);
  }
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) {
      await restaurarParametros();
      await prisma.$disconnect();
    }
  });
  beforeEach(async () => {
    await limpiarTablas(prisma);
    await restaurarParametros();
    const ejemplo = await crearPedidoEjemplo(prisma);
    ({ restaurante, repartidor } = ejemplo);
    await prisma.pedido.delete({ where: { id: ejemplo.pedido.id } });
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: true, abierto: true, ...NEGOCIO } });
    ana = await prisma.cliente.create({ data: { nombre: "Ana López", telefono: "7471112233" } });
    casa = await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: "Casa", direccion: "Calle 5", ...CASA } });
    const producto = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Barbacoa", precio: "240.00" } });
    carrito = { restauranteId: restaurante.id, direccionId: casa.id, productos: [{ productoId: producto.id, cantidad: 1 }] };
  });

  async function llamar(rol, id, metodo, ruta, cuerpo) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(await autorizar(prisma, rol, id)), "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  const comoAna = (metodo, ruta, cuerpo) => llamar("CLIENTE", ana.id, metodo, `/cliente/cuenta${ruta}`, cuerpo);
  const pedir = (extra = {}) => comoAna("POST", "/pedidos", { ...carrito, idRegistro: `cp-${++numero}`, ...extra });
  const negocio = (metodo, ruta, cuerpo) => llamar("RESTAURANTE", restaurante.id, metodo, `/restaurante${ruta}`, cuerpo);
  const reparto = (metodo, ruta, cuerpo) => llamar("REPARTIDOR", repartidor.id, metodo, `/repartidor${ruta}`, cuerpo);
  const admin = (metodo, ruta, cuerpo) => llamar("ADMINISTRADOR", undefined, metodo, `/admin${ruta}`, cuerpo);

  const crearCupon = (datos = {}) =>
    admin("POST", "/cupones", { codigo: "HOLA50", tipo: "MONTO", montoCentavos: 5000, inicio: DIA, fin: "2026-12-31", usosTotales: 10, ...datos });
  const cotizar = async (extra = {}) => (await comoAna("POST", "/cotizar", { ...carrito, ...extra })).datos.cotizacion;
  const cupones = async () => (await admin("GET", "/cupones")).datos.cupones;

  async function entregar(id) {
    assert.equal((await negocio("POST", `/pedidos/${id}/aceptar`, { minutos: 20 })).status, 200);
    const disponible = (await reparto("GET", "/pedidos/disponibles")).datos.pedidos[0];
    assert.equal((await reparto("POST", `/pedidos/${id}/tomar`)).status, 200);
    const { claveEntrega } = await prisma.pedido.findUnique({ where: { id } });
    const cambio = { pedidoId: id, horaTelefono: AHORA.toISOString() };
    const r = await reparto("POST", "/sincronizar", {
      cambios: [{ ...cambio, idCambio: `r-${id}`, a: "RECOGIDO" }, { ...cambio, idCambio: `e-${id}`, a: "ENTREGADO", claveEntrega }],
    });
    assert.deepEqual(r.datos.resultados.map((x) => x.resultado), ["APLICADO", "APLICADO"]);
    return disponible;
  }

  test("en efectivo, con todo: cliente $245, repartidor gana $47 y Pedimo le abona $42", async () => {
    assert.equal((await crearCupon()).status, 201);
    const c = await cotizar({ cupon: " hola50 " });
    assert.deepEqual([c.cargoPrioridadCentavos, c.descuentoCuponCentavos, c.errorCupon, c.totalCentavos], [1000, 5000, null, 22500]);
    const r = await pedir({ cupon: "hola50", prioridad: true, propinaCentavos: 1000, totalCentavos: 24500 });
    assert.equal(r.status, 201);
    const { pedido } = r.datos;
    assert.deepEqual([pedido.cargoPrioridadCentavos, pedido.descuentoCuponCentavos, pedido.cupon, pedido.totalCentavos], [1000, 5000, "HOLA50", 24500]);

    const disponible = await entregar(pedido.id);
    assert.deepEqual(
      [disponible.cargoPrioridadCentavos, disponible.descuentoCuponCentavos, disponible.montoComidaCentavos, disponible.gananciaRepartidorCentavos, disponible.totalCobrarCentavos],
      [1000, 5000, 24000, 4700, 24500]
    );
    const cierre = (await reparto("GET", `/cierre?dia=${DIA}`)).datos;
    assert.deepEqual(
      [cierre.efectivoAEntregar, cierre.ganancias, cierre.prioridad, cierre.cupones, cierre.totalCobrado].map((m) => m.centavos),
      [-4200, 4700, 1000, 5000, 24500]
    );
    assert.equal((await reparto("GET", "/cuenta")).datos.pendienteCentavos, -4200);

    const reporte = (await admin("GET", `/reportes?desde=${DIA}&hasta=${DIA}`)).datos;
    assert.deepEqual(
      [reporte.ventasCentavos, reporte.comisionesRestauranteCentavos, reporte.comisionesEnvioCentavos, reporte.cuponesCentavos, reporte.utilidadCentavos],
      [24000, 2400, 300, 5000, -1800]
    );
    const enPanel = (await admin("GET", `/pedidos?dia=${DIA}`)).datos.pedidos[0];
    assert.deepEqual([enPanel.cargoPrioridadCentavos, enPanel.descuentoCuponCentavos, enPanel.totalClienteCentavos], [1000, 5000, 24500]);
    const enNegocio = (await negocio("GET", `/pedidos/${pedido.id}`)).datos.pedido;
    assert.deepEqual([enNegocio.montoComidaCentavos, enNegocio.totalClienteCentavos], [24000, 24500]);
    const [cupon] = await cupones();
    assert.deepEqual([cupon.usados, cupon.gastadoCentavos, cupon.costoMaximoCentavos], [1, 5000, 50000]);
  });

  test("con tarjeta: se cobra $245 y Pedimo le debe $47 al repartidor, sin tocar el cupón", async () => {
    await crearCupon();
    const { pedido } = (await pedir({ metodoPago: "TARJETA", cupon: "HOLA50", prioridad: true, propinaCentavos: 1000, totalCentavos: 24500 })).datos;
    const pago = await prisma.pago.findUnique({ where: { pedidoId: pedido.id } });
    assert.equal(String(pago.monto), "245");
    await pagos.confirmarPago(simulado.simular(pago.idPreferencia, true));
    await entregar(pedido.id);
    assert.equal((await reparto("GET", "/cuenta")).datos.pendienteCentavos, -4700);
    const cierre = (await reparto("GET", `/cierre?dia=${DIA}`)).datos;
    assert.deepEqual([cierre.efectivoAEntregar.centavos, cierre.cupones.centavos], [-4700, 0]);
  });

  test("envío gratis descuenta el envío de hoy; la cantidad no pasa de productos y envío", async () => {
    await crearCupon({ codigo: "ENVIO", tipo: "ENVIO_GRATIS", montoCentavos: undefined });
    await crearCupon({ codigo: "TODO", montoCentavos: 50000 });
    const envio = await cotizar({ cupon: "ENVIO" });
    assert.deepEqual([envio.descuentoCuponCentavos, envio.totalCentavos], [3000, 24500]);
    // Solo queda la cuota.
    const todo = await cotizar({ cupon: "TODO" });
    assert.deepEqual([todo.descuentoCuponCentavos, todo.totalCentavos], [27000, 500]);
    await admin("PATCH", "/parametros", { cuotaServicioCentavos: 0 });
    const r = await pedir({ metodoPago: "TARJETA", cupon: "TODO" });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /Elige efectivo/);
    const gratis = await pedir({ cupon: "TODO", totalCentavos: 0 });
    assert.equal(gratis.status, 201);
    await entregar(gratis.datos.pedido.id);
    // Pagó $240 y no cobró nada: Pedimo le debe eso y sus $27.
    assert.equal((await reparto("GET", "/cuenta")).datos.pendienteCentavos, -26700);
  });

  test("un cupón que no vale no rompe la cotización, pero no deja pedir", async () => {
    await crearCupon({ minimoCentavos: 25000 });
    await crearCupon({ codigo: "MANANA", inicio: "2026-12-15" });
    for (const [cupon, error] of [["NOEXISTE", /no existe/], ["HOLA50", /desde \$250\.00 en productos/], ["MANANA", /no está vigente/]]) {
      const c = await cotizar({ cupon });
      assert.match(c.errorCupon, error);
      assert.deepEqual([c.descuentoCuponCentavos, c.totalCentavos], [0, 27500]);
      const r = await pedir({ cupon });
      assert.equal(r.status, 409);
      assert.match(r.datos.error, error);
    }
    for (const mal of [{ cupon: 5 }, { cupon: "X".repeat(41) }, { prioridad: "si" }, { prioridad: 1000 }]) assert.equal((await pedir(mal)).status, 400);
    assert.equal(await prisma.pedido.count(), 0);
  });

  test("cada cliente usa el suyo una vez; si el pedido se cancela o se rechaza, lo recupera", async () => {
    await crearCupon();
    const primero = (await pedir({ cupon: "HOLA50" })).datos.pedido;
    assert.equal((await cotizar({ cupon: "HOLA50" })).errorCupon, "Ya usaste ese cupón");
    assert.equal((await comoAna("POST", `/pedidos/${primero.id}/cancelar`)).status, 200);
    const segundo = (await pedir({ cupon: "HOLA50" })).datos.pedido;
    assert.equal(segundo.descuentoCuponCentavos, 5000);
    assert.equal((await negocio("POST", `/pedidos/${segundo.id}/rechazar`, { motivo: "Se acabó" })).status, 200);
    assert.equal((await cotizar({ cupon: "HOLA50" })).errorCupon, null);
    assert.equal((await cupones())[0].usados, 0);
  });

  test("dos clientes a la vez no comparten el último uso", async () => {
    await crearCupon({ usosTotales: 1 });
    const beto = await prisma.cliente.create({ data: { nombre: "Beto", telefono: "7471112244" } });
    const suCasa = await prisma.direccionCliente.create({ data: { clienteId: beto.id, etiqueta: "Casa", direccion: "Calle 6", ...CASA } });
    const respuestas = await Promise.all([
      pedir({ cupon: "HOLA50" }),
      llamar("CLIENTE", beto.id, "POST", "/cliente/cuenta/pedidos", { ...carrito, direccionId: suCasa.id, idRegistro: "beto-1", cupon: "HOLA50" }),
    ]);
    assert.deepEqual(respuestas.map((r) => r.status).sort(), [201, 409]);
    assert.match(respuestas.find((r) => r.status === 409).datos.error, /se agotó/);
    assert.equal(await prisma.pedido.count({ where: { cuponId: { not: null } } }), 1);
    assert.equal((await cupones())[0].estado, "AGOTADO");
  });

  test("un doble toque con cupón deja un solo pedido y los dos reciben respuesta buena", async () => {
    await crearCupon();
    const cuerpo = { ...carrito, idRegistro: "doble", cupon: "HOLA50" };
    const [a, b] = await Promise.all([comoAna("POST", "/pedidos", cuerpo), comoAna("POST", "/pedidos", cuerpo)]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(a.datos.pedido.id, b.datos.pedido.id);
    assert.equal((await comoAna("POST", "/pedidos", cuerpo)).status, 200); // y el reintento de después
  });

  test("los prioritarios salen primero; en $0 no se ofrece ni se cobra", async () => {
    const aceptado = async (extra) => {
      const { id } = (await pedir(extra)).datos.pedido;
      await negocio("POST", `/pedidos/${id}/aceptar`, { minutos: 20 });
      return id;
    };
    await prisma.parametros.updateMany({ data: { pedidosParaConfianza: 0 } }); // para tener varios a la vez
    const ids = [await aceptado({}), await aceptado({ prioridad: true }), await aceptado({}), await aceptado({ prioridad: true })];
    const lista = (await reparto("GET", "/pedidos/disponibles")).datos.pedidos.map((p) => p.id);
    assert.deepEqual(lista, [ids[1], ids[3], ids[0], ids[2]]);

    for (const mal of [-1, 5001, 10.5, "1000"]) assert.equal((await admin("PATCH", "/parametros", { cargoPrioridadCentavos: mal })).status, 400);
    assert.equal((await admin("PATCH", "/parametros", { cargoPrioridadCentavos: 0 })).datos.parametros.cargoPrioridadCentavos, 0);
    const r = await pedir({ prioridad: true });
    assert.equal(r.datos.pedido.cargoPrioridadCentavos, 0);
  });

  test("administrador: crea, pausa y cambia los límites; el código no se repite ni se edita", async () => {
    const creado = (await crearCupon({ codigo: "hola50" })).datos.cupon;
    assert.deepEqual([creado.codigo, creado.estado, creado.usosPorCliente, creado.minimoCentavos], ["HOLA50", "VIGENTE", 1, 0]);
    assert.equal((await crearCupon()).status, 409);
    for (const mal of [
      { codigo: "AB" }, { codigo: "CON ESPACIO" }, { tipo: "REGALO" }, { montoCentavos: 0 }, { montoCentavos: 50001 }, { montoCentavos: 10.5 },
      { tipo: "ENVIO_GRATIS" }, { usosTotales: undefined }, { usosTotales: 0 }, { usosPorCliente: 11 }, { minimoCentavos: -1 },
      { fin: "2026-12-13" }, { inicio: "2026-12-01", fin: "2026-12-02" }, { fin: "2028-01-01" }, { fin: "mañana" },
    ]) {
      assert.equal((await crearCupon({ codigo: "OTRO1", ...mal })).status, 400, JSON.stringify(mal));
    }
    const editar = (cambios, id = creado.id) => admin("PATCH", `/cupones/${id}`, cambios);
    const { cupon } = (await editar({ activo: false, usosTotales: 20, minimoCentavos: 10000 })).datos;
    assert.deepEqual([cupon.estado, cupon.costoMaximoCentavos, cupon.minimoCentavos], ["PAUSADO", 100000, 10000]);
    assert.match((await cotizar({ cupon: "HOLA50" })).errorCupon, /no está vigente/);
    for (const mal of [{}, { codigo: "NUEVO" }, { montoCentavos: 100 }, { activo: "si" }, { usosPorCliente: 21 }]) assert.equal((await editar(mal)).status, 400, JSON.stringify(mal));
    assert.equal((await editar({ activo: true }, 999)).status, 404);
    assert.equal(await prisma.auditoria.count({ where: { entidad: "Cupon" } }), 2);
    assert.equal((await comoAna("GET", "/../../admin/cupones")).status, 403);
  });
});
