// Aceptar en automático, demanda y seguro de accidentes.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { leerIne } = require("../../src/ine");
const { crearPagos } = require("../../src/pagos");
const { crearSimulado } = require("../../src/pagos/simulado");
const { crearReparto } = require("../../src/repartir");
const { vencerPedidos } = require("../../src/vencimientos");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, crearPedido } = require("../ayudantes/baseDatos");

const INICIO = new Date("2026-12-16T18:00:00Z"); // miércoles, mediodía en México
const aLos = (minutos) => new Date(INICIO.getTime() + minutos * 60_000);

describe("automático, demanda y seguro en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ahora;
  let simulado;
  let pagos;
  let reparto;
  let restaurante;
  let luis;
  let eva;
  let pedido;
  let ana;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma);
    simulado = crearSimulado({ urlApp: "http://app" });
    pagos = crearPagos({ modo: "simulado" }, prisma, { procesador: simulado, registrarError: () => {} });
    reparto = crearReparto(prisma, { registrarError: (e) => assert.fail(e) });
    servidor = crearApp(prisma, { ahora: () => ahora, pagos }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    ahora = INICIO;
    await limpiarTablas(prisma);
    ({ restaurante, repartidor: luis, pedido } = await crearPedidoEjemplo(prisma)); // capital de $500, pedido de $300
    eva = await prisma.repartidor.create({ data: { nombre: "Eva", telefono: "555-0009", disponibleHasta: new Date("2100-01-01"), ...leerIne("OTRA00000000000000") } });
    ana = await prisma.cliente.create({ data: { nombre: "Ana", telefono: "7471112233" } });
  });

  async function llamar(rol, id, metodo, ruta, cuerpo) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(await autorizar(prisma, rol, id)), "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  const como = (r) => (metodo, ruta, cuerpo) => llamar("REPARTIDOR", r.id, metodo, `/repartidor${ruta}`, cuerpo);
  const admin = (metodo, ruta, cuerpo) => llamar("ADMINISTRADOR", undefined, metodo, `/admin${ruta}`, cuerpo);
  const encender = (...quienes) => prisma.repartidor.updateMany({ where: { id: { in: quienes.map((r) => r.id) } }, data: { aceptaAutomatico: true } });
  const leer = (id = pedido.id) => prisma.pedido.findUnique({ where: { id } });
  const otro = (datos = {}) => crearPedido(prisma, { restauranteId: restaurante.id }).then(({ id }) => prisma.pedido.update({ where: { id }, data: datos }));
  /** La ruta asigna después de responder. */
  async function esperar(condicion) {
    for (let i = 0; i < 100; i++) {
      if (await condicion()) return;
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.fail("No ocurrió a tiempo");
  }

  test("encender el modo le asigna el que espera; confirma y repetirlo no cambia nada", async () => {
    assert.equal((await como(luis)("GET", "/disponibilidad")).datos.aceptaAutomatico, false);
    assert.equal((await como(luis)("POST", "/automatico", { activo: "sí" })).status, 400);
    assert.equal((await como(luis)("POST", "/automatico", { activo: true })).datos.aceptaAutomatico, true);
    await esperar(async () => (await leer()).repartidorId === luis.id);

    const [suyo] = (await como(luis)("GET", "/pedidos")).datos.pedidos;
    assert.equal(suyo.estado, "ASIGNADO");
    assert.equal(suyo.confirmarAntesDe, aLos(3).toISOString());

    const r = await como(luis)("POST", `/pedidos/${pedido.id}/confirmar`);
    assert.equal(r.status, 200);
    assert.equal(r.datos.pedido.confirmarAntesDe, null);
    assert.equal((await como(luis)("POST", `/pedidos/${pedido.id}/confirmar`)).status, 200);
    assert.equal(await prisma.auditoria.count({ where: { accion: "CONFIRMADO POR REPARTIDOR" } }), 1);
    assert.equal((await como(eva)("POST", `/pedidos/${pedido.id}/confirmar`)).status, 409);

    await vencerPedidos(prisma, aLos(10));
    assert.equal((await leer()).repartidorId, luis.id, "confirmado ya no se suelta");
  });

  test("dos repartidores y un pedido: solo uno lo recibe, primero quien lleva más tiempo sin recibir", async () => {
    await encender(luis, eva);
    await prisma.repartidor.update({ where: { id: luis.id }, data: { ultimaAsignacionEn: aLos(-10) } });
    await prisma.repartidor.update({ where: { id: eva.id }, data: { ultimaAsignacionEn: aLos(-60) } });
    await Promise.all([reparto.asignar(INICIO), reparto.asignar(INICIO), reparto.asignar(INICIO)]);
    assert.equal((await leer()).repartidorId, eva.id);
    assert.equal(await prisma.auditoria.count({ where: { accion: { contains: "automático" } } }), 1);

    const segundo = await otro();
    const tercero = await otro();
    await reparto.asignar(INICIO);
    assert.equal((await leer(segundo.id)).repartidorId, luis.id);
    assert.equal((await leer(tercero.id)).repartidorId, null, "en automático, uno a la vez");
  });

  test("sin confirmar en 3 minutos regresa a la lista, se apaga su modo y el plazo del cliente no se reinicia", async () => {
    await prisma.pedido.update({ where: { id: pedido.id }, data: { origen: "APP", clienteId: ana.id, destinoLatitud: "17.676", destinoLongitud: "-99.38", aceptadoEn: aLos(-18) } });
    await encender(luis);
    await reparto.asignar(INICIO);
    await vencerPedidos(prisma, aLos(2.9));
    assert.equal((await leer()).estado, "ASIGNADO");

    const { sinTomar } = await vencerPedidos(prisma, aLos(3)); // 21 minutos desde que se aceptó
    assert.deepEqual(sinTomar.map((p) => p.id), [pedido.id]);
    const final = await leer();
    assert.deepEqual([final.estado, final.repartidorId, final.soltadoEn, final.codigoRecogida], ["CANCELADO", null, null, null]);
    assert.equal((await prisma.repartidor.findUnique({ where: { id: luis.id } })).aceptaAutomatico, false);
    ahora = aLos(3);
    assert.equal((await como(luis)("POST", `/pedidos/${pedido.id}/confirmar`)).status, 409);
  });

  test("no se le asigna otra vez el que dejó pasar ni el que soltó, y otro sí lo recibe", async () => {
    await encender(luis);
    await reparto.asignar(INICIO);
    await vencerPedidos(prisma, aLos(3));
    await encender(luis);
    await reparto.asignar(aLos(3));
    assert.equal((await leer()).repartidorId, null);
    assert.equal((await como(luis)("POST", `/pedidos/${pedido.id}/tomar`)).status, 200, "a mano sí puede");

    const soltado = await otro();
    const cambio = { idCambio: "suelta-1", pedidoId: pedido.id, a: "PENDIENTE", motivo: "Se ponchó la llanta", horaTelefono: INICIO.toISOString() };
    assert.equal((await como(luis)("POST", "/sincronizar", { cambios: [cambio] })).datos.resultados[0].resultado, "APLICADO");
    await esperar(async () => (await leer(soltado.id)).repartidorId === luis.id); // al quedar libre recibe el siguiente
    assert.equal((await leer()).repartidorId, null);

    await encender(eva);
    await reparto.asignar(aLos(4));
    assert.equal((await leer()).repartidorId, eva.id);
  });

  test("respeta disponibilidad, capital y modo apagado", async () => {
    await reparto.asignar(INICIO);
    assert.equal((await leer()).repartidorId, null, "apagado");
    await encender(luis, eva);
    await prisma.repartidor.update({ where: { id: luis.id }, data: { disponibleHasta: aLos(-1) } });
    await prisma.repartidor.update({ where: { id: eva.id }, data: { capitalMaximo: "299.00" } });
    await reparto.asignar(INICIO);
    assert.equal((await leer()).repartidorId, null);
  });

  test("el cliente cancela antes de que confirme: no paga el envío y el repartidor no cobra", async () => {
    const datos = { origen: "APP", metodoPago: "TARJETA", clienteId: ana.id, destinoLatitud: "17.676", destinoLongitud: "-99.38", aceptadoEn: INICIO, porcentajeCancelacion: 50 };
    await prisma.pedido.update({ where: { id: pedido.id }, data: datos });
    const { idPreferencia } = await simulado.crearPreferencia({ pedidoId: pedido.id, totalCentavos: 33000 });
    await prisma.pago.create({ data: { pedidoId: pedido.id, proveedor: "simulado", idPreferencia, idPago: `${simulado.simular(idPreferencia, true)}`, estado: "APROBADO", monto: "330.00", comisionProcesador: "13.36" } });
    await encender(luis);
    await reparto.asignar(INICIO);

    const visto = (await llamar("CLIENTE", ana.id, "GET", `/cliente/cuenta/pedidos/${pedido.id}`)).datos.pedido;
    const r = await llamar("CLIENTE", ana.id, "POST", `/cliente/cuenta/pedidos/${pedido.id}/cancelar`, { cargoCentavos: visto.cancelacionConCargo.cargoCentavos });
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    assert.equal(visto.sinConfirmar, true);
    assert.equal(visto.cancelacionConCargo.cargoCentavos, 15000); // 50% de $300, sin los $30 de envío
    const final = await leer();
    assert.deepEqual([final.estado, final.repartidorId, final.confirmarAntesDe], ["CANCELADO", null, null]);
    assert.equal((await como(luis)("GET", "/cuenta")).datos.porPagarCentavos, 0);
  });

  test("demanda: sin datos suficientes, y después horas y negocios sin cantidades", async () => {
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { latitud: "17.666", longitud: "-99.38" } });
    await prisma.pedido.updateMany({ data: { creadoEn: aLos(-30) } });
    const { datos } = await como(luis)("GET", "/demanda");
    assert.deepEqual([datos.hoy, datos.dias], [3, null]);
    assert.deepEqual(datos.negocios, [{ id: restaurante.id, nombre: "Fonda Prueba", nivel: "NORMAL", ubicacion: { latitud: 17.666, longitud: -99.38 } }]);

    for (let i = 0; i < 30; i++) await otro({ creadoEn: aLos(-30) });
    ahora = aLos(6); // la respuesta se guarda 5 minutos
    const lleno = (await como(luis)("GET", "/demanda")).datos;
    assert.deepEqual(lleno.dias[3], { dia: 3, horas: [{ hora: 11, nivel: "ALTA" }] });
    assert.equal(lleno.negocios[0].nivel, "ALTA");
  });

  test("seguro: oculto sin datos o vencido", async () => {
    const ver = async () => (await como(luis)("GET", "/seguro")).datos.seguro;
    const datos = { aseguradora: "Seguros Prueba", poliza: "A-1", telefono: "7471234567", venceEn: "2026-12-16", pasos: "Llama y da tu número de póliza" };
    assert.equal(await ver(), null);
    assert.deepEqual((await admin("GET", "/seguro")).datos, { ok: true, seguro: null, vencido: false });
    assert.equal((await admin("PUT", "/seguro", { ...datos, poliza: "" })).status, 400);
    assert.equal((await admin("PUT", "/seguro", datos)).status, 200);
    assert.deepEqual(await ver(), datos);
    ahora = new Date("2026-12-17T18:00:00Z");
    assert.equal(await ver(), null);
    assert.equal((await admin("GET", "/seguro")).datos.vencido, true);
    assert.equal((await llamar("REPARTIDOR", luis.id, "PUT", "/admin/seguro", datos)).status, 403);
  });
});
