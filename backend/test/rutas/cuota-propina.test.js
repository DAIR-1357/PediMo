// Cuota de servicio, propina y pedido mínimo: de la app al cierre, la cuenta, el corte y el reporte.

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

describe("cuota, propina y mínimo en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let simulado;
  let pagos;
  let restaurante;
  let repartidor;
  let ana;
  let carrito;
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
    const casa = await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: "Casa", direccion: "Calle 5", ...CASA } });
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

  test("en efectivo: cliente $285, repartidor $37 y debe $8, negocio paga $24 y Pedimo gana $32", async () => {
    const { cotizacion } = (await comoAna("POST", "/cotizar", carrito)).datos;
    assert.deepEqual([cotizacion.tarifaClienteCentavos, cotizacion.cuotaServicioCentavos, cotizacion.totalCentavos], [3000, 500, 27500]);
    const r = await pedir({ propinaCentavos: 1000, totalCentavos: 28500 });
    assert.equal(r.status, 201);
    const { pedido } = r.datos;
    assert.deepEqual([pedido.cuotaServicioCentavos, pedido.propinaCentavos, pedido.totalCentavos], [500, 1000, 28500]);

    const disponible = await entregar(pedido.id);
    assert.deepEqual([disponible.montoComidaCentavos, disponible.gananciaRepartidorCentavos, disponible.totalCobrarCentavos], [24000, 3700, 28500]);

    const cierre = (await reparto("GET", `/cierre?dia=${DIA}`)).datos;
    assert.deepEqual(
      [cierre.efectivoAEntregar, cierre.ganancias, cierre.propinas, cierre.totalCobrado].map((m) => m.centavos),
      [800, 3700, 1000, 28500]
    );
    assert.equal((await reparto("GET", "/cuenta")).datos.pendienteCentavos, 800);

    const reporte = (await admin("GET", `/reportes?desde=${DIA}&hasta=${DIA}`)).datos;
    assert.deepEqual(
      [reporte.ventasCentavos, reporte.comisionesRestauranteCentavos, reporte.comisionesEnvioCentavos, reporte.cuotasServicioCentavos, reporte.utilidadCentavos],
      [24000, 2400, 300, 500, 3200]
    );
    const enPanel = (await admin("GET", `/pedidos?dia=${DIA}`)).datos.pedidos[0];
    assert.deepEqual([enPanel.cuotaServicioCentavos, enPanel.propinaCentavos, enPanel.totalClienteCentavos], [500, 1000, 28500]);
    assert.equal((await negocio("GET", `/pedidos/${pedido.id}`)).datos.pedido.totalClienteCentavos, 28500);
  });

  test("con tarjeta: se cobra $285 y Pedimo le debe $37 al repartidor", async () => {
    const { pedido, urlPago } = (await pedir({ metodoPago: "TARJETA", propinaCentavos: 1000, totalCentavos: 28500 })).datos;
    assert.ok(urlPago);
    const pago = await prisma.pago.findUnique({ where: { pedidoId: pedido.id } });
    assert.equal(String(pago.monto), "285");
    await pagos.confirmarPago(simulado.simular(pago.idPreferencia, true));
    const disponible = await entregar(pedido.id);
    assert.equal(disponible.totalCobrarCentavos, 0);
    assert.equal((await reparto("GET", "/cuenta")).datos.pendienteCentavos, -3700);
    assert.equal((await reparto("GET", `/cierre?dia=${DIA}`)).datos.efectivoAEntregar.centavos, -3700);
  });

  test("si el total cambió después de que lo vio, no se crea el pedido; sin total, como antes", async () => {
    assert.equal((await admin("PATCH", "/parametros", { cuotaServicioCentavos: 800 })).status, 200);
    const r = await pedir({ totalCentavos: 27500 });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /El total cambió: ahora es de \$278\.00/);
    assert.equal(await prisma.pedido.count(), 0);
    const anterior = await pedir();
    assert.equal(anterior.status, 201);
    assert.equal(anterior.datos.pedido.totalCentavos, 27800);
  });

  test("propina y cuota fuera de rango: 400", async () => {
    for (const propinaCentavos of [-1, 20001, 10.5, "1000", null]) assert.equal((await pedir({ propinaCentavos })).status, 400);
    for (const cuotaServicioCentavos of [-1, 5001, 10.5, "500"]) assert.equal((await admin("PATCH", "/parametros", { cuotaServicioCentavos })).status, 400);
  });

  test("pedido mínimo: lo fija el negocio, se ve en el catálogo y no deja pedir menos", async () => {
    for (const mal of [-1, 100001, 10.5, "100"]) assert.equal((await negocio("PATCH", "/tienda", { pedidoMinimoCentavos: mal })).status, 400);
    const { tienda } = (await negocio("PATCH", "/tienda", { pedidoMinimoCentavos: 25000 })).datos;
    assert.equal(tienda.pedidoMinimoCentavos, 25000);
    const catalogo = await (await fetch(`${base}/catalogo/negocios/${restaurante.id}`)).json();
    assert.equal(catalogo.negocio.pedidoMinimoCentavos, 25000);
    assert.equal((await comoAna("POST", "/cotizar", carrito)).datos.cotizacion.faltaMinimoCentavos, 1000);
    // La propina no cuenta para el mínimo.
    const r = await pedir({ propinaCentavos: 2000 });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /mínimo .* \$250\.00 en productos\. Te faltan \$10\.00/);
    await negocio("PATCH", "/tienda", { pedidoMinimoCentavos: 24000 });
    assert.equal((await pedir()).status, 201);
  });
});
