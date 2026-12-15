// Pedido con tarjeta cancelado después de recogido, y pagos de Pedimo a los repartidores.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { crearPagos } = require("../../src/pagos");
const { crearSimulado } = require("../../src/pagos/simulado");
const { repartirCancelacion } = require("../../src/calculos/cancelacion");
const { porPagarEnCorte } = require("../../src/calculos/reporte");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, crearPedido } = require("../ayudantes/baseDatos");

// $300 a 2 km: cliente $330, negocio $270 después de comisión, repartidor $27.
const EJEMPLO = { montoComidaCentavos: 30000, comisionCentavos: 3000, tarifaClienteCentavos: 3000, pagoRepartidorCentavos: 2700 };

test("repartirCancelacion: el negocio cobra siempre; la causa dice quién lo absorbe", () => {
  const reparto = (causa) => Object.values(repartirCancelacion({ causa, ...EJEMPLO }));
  // devolución al cliente, negocio, pago al repartidor, descuento al repartidor, pérdida de Pedimo
  assert.deepEqual(reparto("CLIENTE"), [0, 27000, 2700, 0, 0]);
  assert.deepEqual(reparto("REPARTIDOR"), [33000, 27000, 0, 27000, 0]);
  assert.deepEqual(reparto("SIN_RESPONSABLE"), [33000, 27000, 0, 0, 27000]);
  // Con cuota y propina: se devuelve todo, y por causa del cliente el repartidor cobra también su propina.
  const completo = (causa) => Object.values(repartirCancelacion({ causa, ...EJEMPLO, cuotaServicioCentavos: 500, propinaCentavos: 1000 }));
  assert.deepEqual(completo("CLIENTE"), [0, 27000, 3700, 0, 0]);
  assert.deepEqual(completo("REPARTIDOR"), [34500, 27000, 0, 27000, 0]);
  assert.deepEqual(completo("SIN_RESPONSABLE"), [34500, 27000, 0, 0, 27000]);
  assert.throws(() => reparto("OTRA"), /Causa desconocida/);
  assert.throws(() => repartirCancelacion({ causa: "CLIENTE", ...EJEMPLO, comisionCentavos: 10.5 }), TypeError);
});

test("porPagarEnCorte: lo que se debía al cerrar, sin pasar de lo que se debe hoy", () => {
  assert.equal(porPagarEnCorte(-27000, -30000), 27000);
  assert.equal(porPagarEnCorte(-27000, -24000), 24000);
  assert.equal(porPagarEnCorte(-27000, 500), 0);
  assert.equal(porPagarEnCorte(300, -2700), 0);
});

describe("en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ahora;
  let simulado;
  let pagos;
  let restaurante;
  let repartidor;
  let ana;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma);
    simulado = crearSimulado({ urlApp: "http://app" });
    pagos = crearPagos({ modo: "simulado" }, prisma, { procesador: simulado, registrarError: () => {} });
    servidor = crearApp(prisma, { ahora: () => ahora, pagos }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    ahora = new Date("2026-12-09T18:00:00Z"); // miércoles; la semana es del 7 al 13
    await limpiarTablas(prisma);
    ({ restaurante, repartidor } = await crearPedidoEjemplo(prisma));
    ana = await prisma.cliente.create({ data: { nombre: "Ana", telefono: "7471112233" } });
  });

  async function llamar(ruta, { rol = "ADMINISTRADOR", id, cuerpo } = {}) {
    const r = await fetch(base + ruta, {
      method: cuerpo === undefined ? "GET" : "POST",
      headers: { ...(await autorizar(prisma, rol, id)), ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }

  /** Pedido de la app pagado con tarjeta, en el estado pedido. */
  async function conTarjeta(estado, dia = "2026-12-09") {
    const { id } = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, dia });
    const pedido = await prisma.pedido.update({
      where: { id },
      data: { estado, origen: "APP", metodoPago: "TARJETA", clienteId: ana.id, destinoLatitud: "17.676", destinoLongitud: "-99.38" },
    });
    const { idPreferencia } = await simulado.crearPreferencia({ pedidoId: id, totalCentavos: 33000 });
    const idPago = `${simulado.simular(idPreferencia, true)}`;
    await prisma.pago.create({ data: { pedidoId: id, proveedor: "simulado", idPreferencia, idPago, estado: "APROBADO", monto: "330.00", comisionProcesador: "13.36" } });
    return { pedido, idPago };
  }
  let n = 0;
  const cancelar = (pedidoId) =>
    llamar("/repartidor/sincronizar", {
      rol: "REPARTIDOR", id: repartidor.id,
      cuerpo: { cambios: [{ idCambio: `x-${++n}`, pedidoId, a: "CANCELADO", motivo: "No salió nadie", horaTelefono: ahora.toISOString() }] },
    });
  const resolver = (id, causa, motivo = "Se revisó por teléfono") => llamar(`/admin/pedidos/${id}/resolver`, { cuerpo: { causa, motivo } });
  const cuenta = async () => (await llamar("/repartidor/cuenta", { rol: "REPARTIDOR", id: repartidor.id })).datos;
  const corteNegocio = async () => (await llamar("/restaurante/corte?semana=2026-12-07", { rol: "RESTAURANTE", id: restaurante.id })).datos;
  const comoAna = async (id) => (await llamar(`/cliente/cuenta/pedidos/${id}`, { rol: "CLIENTE", id: ana.id })).datos.pedido;
  const reporte = async () => (await llamar("/admin/reportes?desde=2026-12-07&hasta=2026-12-13")).datos;

  test("recogido y cancelado: no se devuelve todavía, el negocio ya lo cobra y el administrador lo ve pendiente", async () => {
    const { pedido, idPago } = await conTarjeta("RECOGIDO");
    assert.equal((await cancelar(pedido.id)).datos.resultados[0].resultado, "APLICADO");
    await pagos.reintentarReembolsos();
    assert.equal(simulado.reembolsado(idPago), false);
    assert.equal((await comoAna(pedido.id)).devolucion, "EN_REVISION");

    const corte = await corteNegocio();
    assert.deepEqual([corte.entregados.pedidos, corte.canceladosCobrados, corte.pagoAlNegocioCentavos], [1, 1, 27000]);
    const { datos } = await llamar("/admin/pedidos/pendientes");
    assert.deepEqual(datos.pedidos.map((p) => [p.id, p.porResolver, p.reembolsoPendiente, p.opciones.length]), [[pedido.id, true, false, 3]]);
    assert.deepEqual((await cuenta()).cancelaciones.map((c) => c.causa), [null]);
  });

  test("por causa del cliente: no se devuelve, el repartidor cobra su envío y cuenta como venta", async () => {
    const { pedido, idPago } = await conTarjeta("RECOGIDO");
    await cancelar(pedido.id);
    assert.equal((await resolver(pedido.id, "CLIENTE")).status, 200);
    await pagos.reintentarReembolsos();
    assert.equal(simulado.reembolsado(idPago), false);
    assert.equal((await comoAna(pedido.id)).devolucion, "NO_APLICA");
    const c = await cuenta();
    assert.deepEqual([c.pendienteCentavos, c.cancelaciones[0].pagoCentavos], [-2700, 2700]);
    const r = await reporte();
    assert.deepEqual([r.pedidosEntregados, r.canceladosCobrados, r.ventasCentavos, r.perdidasCancelacionCentavos], [0, 1, 30000, 0]);
    assert.equal(r.utilidadCentavos, 3000 + 300 - 1336);
    assert.equal((await corteNegocio()).pagoAlNegocioCentavos, 27000);
  });

  test("por causa del repartidor: se devuelve y se descuenta de su cuenta; repetirlo no cambia nada", async () => {
    const { pedido, idPago } = await conTarjeta("RECOGIDO");
    await cancelar(pedido.id);
    assert.equal((await resolver(pedido.id, "REPARTIDOR")).datos.pedido.estadoPago, "REEMBOLSADO");
    assert.equal(simulado.reembolsado(idPago), true);
    assert.equal((await comoAna(pedido.id)).devolucion, "DEVUELTA");
    assert.equal((await cuenta()).pendienteCentavos, 27000);
    assert.equal((await reporte()).utilidadCentavos, 0);

    const otra = await resolver(pedido.id, "REPARTIDOR");
    assert.deepEqual([otra.status, otra.datos.repetido], [200, true]);
    assert.equal((await resolver(pedido.id, "CLIENTE")).status, 409);
    assert.equal(await prisma.auditoria.count({ where: { accion: "CANCELACION_RESUELTA" } }), 1);
    assert.equal((await cuenta()).pendienteCentavos, 27000);
  });

  test("sin responsable: se devuelve y lo absorbe Pedimo", async () => {
    const { pedido } = await conTarjeta("RECOGIDO");
    await cancelar(pedido.id);
    await resolver(pedido.id, "SIN_RESPONSABLE");
    assert.equal((await cuenta()).pendienteCentavos, 0);
    const r = await reporte();
    assert.deepEqual([r.ventasCentavos, r.perdidasCancelacionCentavos, r.utilidadCentavos], [0, 27000, -27000]);
  });

  test("entra al corte una sola vez, se resuelva antes o después de generarlo", async () => {
    const { pedido } = await conTarjeta("RECOGIDO");
    await cancelar(pedido.id);
    ahora = new Date("2026-12-14T18:00:00Z");
    const generado = await llamar("/admin/cortes", { cuerpo: { restauranteId: restaurante.id, semana: "2026-12-07" } });
    assert.deepEqual([generado.status, generado.datos.corte.pagoAlNegocioCentavos], [201, 27000]);
    await resolver(pedido.id, "SIN_RESPONSABLE");
    assert.equal((await corteNegocio()).pagoAlNegocioCentavos, 27000);
    const siguiente = (await llamar("/restaurante/corte?semana=2026-12-14", { rol: "RESTAURANTE", id: restaurante.id })).datos;
    assert.equal(siguiente.pagoAlNegocioCentavos, 0);
  });

  test("resolver: solo lo que está por resolver, con causa y motivo válidos", async () => {
    const asignado = await conTarjeta("ASIGNADO");
    await cancelar(asignado.pedido.id); // sin recoger: se devuelve solo
    assert.equal((await resolver(asignado.pedido.id, "CLIENTE")).status, 409);
    const { pedido } = await conTarjeta("RECOGIDO");
    assert.equal((await resolver(pedido.id, "CLIENTE")).status, 409);
    await cancelar(pedido.id);
    assert.equal((await resolver(pedido.id, "NADIE")).status, 400);
    assert.equal((await resolver(pedido.id, "CLIENTE", "")).status, 400);
    assert.equal((await resolver(9999, "CLIENTE")).status, 404);
    // En efectivo no cambia nada: el repartidor ya le pagó al negocio.
    const efectivo = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "RECOGIDO", dia: "2026-12-09" });
    await cancelar(efectivo.id);
    assert.equal((await resolver(efectivo.id, "CLIENTE")).status, 409);
    assert.equal((await prisma.pedido.findUnique({ where: { id: efectivo.id } })).porResolver, false);
  });

  test("pago al repartidor: neto del corte, sin pasar de lo que se le debe y sin duplicarse", async () => {
    for (let i = 0; i < 10; i += 1) await conTarjeta("ENTREGADO");
    for (let i = 0; i < 10; i += 1) await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "ENTREGADO", dia: "2026-12-09" });
    const lista = async () => (await llamar("/admin/pagos-repartidores")).datos;
    assert.deepEqual((await lista()).repartidores.map((r) => [r.debeCentavos, r.porPagarCentavos]), [[24000, 0]]); // la semana no cierra

    ahora = new Date("2026-12-14T18:00:00Z"); // lunes
    await conTarjeta("ENTREGADO", "2026-12-14"); // ya es de la semana siguiente
    const l = await lista();
    assert.deepEqual(l.corte, { desde: "2026-12-07", hasta: "2026-12-13", plazoPago: "2026-12-15" });
    assert.deepEqual(l.repartidores, [{ id: repartidor.id, nombre: repartidor.nombre, estado: "ACTIVO", cuentaBancaria: null, debeCentavos: 26700, porPagarCentavos: 24000 }]);

    const pagar = (cuerpo) => llamar(`/admin/repartidores/${repartidor.id}/pagos`, { cuerpo });
    const pago = { idRegistro: "p-1", montoCentavos: 24000, comprobante: "SPEI 1" };
    assert.equal((await pagar({ ...pago, montoCentavos: 26701 })).status, 409);
    assert.equal((await pagar({ ...pago, comprobante: "" })).status, 400);
    assert.equal((await pagar({ ...pago, montoCentavos: 10.5 })).status, 400);
    assert.equal((await pagar(pago)).status, 201);
    assert.deepEqual([(await pagar(pago)).status, (await pagar({ ...pago, comprobante: "SPEI 2" })).status], [200, 409]);
    const c = await cuenta();
    assert.deepEqual([c.pendienteCentavos, c.porPagarCentavos, c.pagos.length, c.pagos[0].comprobante], [-2700, 0, 1, "SPEI 1"]);
  });

  test("dos pagos a la vez no pasan de lo que se debe", async () => {
    await conTarjeta("ENTREGADO");
    const pagar = (idRegistro) => llamar(`/admin/repartidores/${repartidor.id}/pagos`, { cuerpo: { idRegistro, montoCentavos: 2700, comprobante: idRegistro } });
    const estados = (await Promise.all([pagar("a"), pagar("b")])).map((r) => r.status).sort();
    assert.deepEqual(estados, [201, 409]);
    assert.equal((await cuenta()).pendienteCentavos, 0);
  });

  test("la base no acepta resolver un pedido en efectivo ni dejarlo resuelto y pendiente a la vez", async () => {
    const efectivo = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "CANCELADO" });
    await assert.rejects(prisma.pedido.update({ where: { id: efectivo.id }, data: { porResolver: true } }));
    const { pedido } = await conTarjeta("CANCELADO");
    await assert.rejects(prisma.pedido.update({ where: { id: pedido.id }, data: { porResolver: true, causaCancelacion: "CLIENTE" } }));
  });
});
