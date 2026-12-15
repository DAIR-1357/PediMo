// El cliente cancela un pedido con tarjeta que el negocio ya aceptó: cuánto paga, a quién le toca y qué se le devuelve.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { crearRutas } = require("../../src/rutasMapa");
const { crearPagos } = require("../../src/pagos");
const { crearMercadoPago } = require("../../src/pagos/mercadoPago");
const { crearSimulado } = require("../../src/pagos/simulado");
const { vencerPedidos } = require("../../src/vencimientos");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo } = require("../ayudantes/baseDatos");

const mx = (hora) => new Date(`2026-12-14T${hora}:00-06:00`); // lunes
const HORARIO = { 1: [["09:00", "20:00"]] };
const NEGOCIO = { latitud: "17.666000", longitud: "-99.380000" };
const CASA = { latitud: 17.6795, longitud: -99.38 }; // 1.95 km: envío de $30

test("Mercado Pago: la devolución parcial lleva el monto en pesos y su propia clave; la completa va vacía", async () => {
  const llamadas = [];
  const consultar = async (url, opciones) => {
    llamadas.push([url, JSON.parse(opciones.body), opciones.headers["X-Idempotency-Key"]]);
    return { ok: true, json: async () => ({}) };
  };
  const mp = crearMercadoPago({ token: "tok" }, { consultar });
  await mp.reembolsar("99", 19050);
  await mp.reembolsar("99");
  assert.deepEqual(llamadas, [
    ["https://api.mercadopago.com/v1/payments/99/refunds", { amount: 190.5 }, "reembolso-99-19050"],
    ["https://api.mercadopago.com/v1/payments/99/refunds", {}, "reembolso-99"],
  ]);
});

describe("cancelar con cargo en pedimo_test", () => {
  let prisma;
  let servidor;
  let reloj;
  let base;
  let simulado;
  let pagos;
  let restaurante;
  let repartidor;
  let ana;
  let carrito;
  let numero = 0;
  const enviados = [];

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    simulado = crearSimulado({ urlApp: "http://app" });
    pagos = crearPagos({ modo: "simulado" }, prisma, { procesador: simulado, registrarError: () => {} });
    servidor = crearApp(prisma, { ahora: () => reloj, enviarAviso: async (a) => enviados.push(a), rutas: crearRutas({ modo: "linea" }), pagos }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  async function restaurarParametros() {
    await prisma.parametros.deleteMany();
    await prisma.tarifa.deleteMany();
    await sembrar(prisma, { ahora: new Date("2026-01-01T06:00:00Z") }); // antes del reloj fijo de la prueba, sin importar el día en que se corra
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
    reloj = mx("10:00");
    enviados.length = 0;
    await restaurarParametros();
    const ejemplo = await crearPedidoEjemplo(prisma);
    ({ restaurante, repartidor } = ejemplo);
    await prisma.pedido.delete({ where: { id: ejemplo.pedido.id } });
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: true, abierto: true, aceptaRecoger: true, horario: HORARIO, ...NEGOCIO } });
    ana = await prisma.cliente.create({ data: { nombre: "Ana López", telefono: "7471112233" } });
    const casa = await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: "Casa", direccion: "Calle 5", ...CASA } });
    const producto = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Barbacoa", precio: "300.00" } });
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
  const negocio = (metodo, ruta, cuerpo) => llamar("RESTAURANTE", restaurante.id, metodo, `/restaurante${ruta}`, cuerpo);
  const reparto = (metodo, ruta, cuerpo) => llamar("REPARTIDOR", repartidor.id, metodo, `/repartidor${ruta}`, cuerpo);
  const admin = (metodo, ruta, cuerpo) => llamar("ADMINISTRADOR", undefined, metodo, `/admin${ruta}`, cuerpo);

  /** $300 + $30 + $5 + $10 de propina = $345, pagado con tarjeta y aceptado. */
  async function pedir(extra = {}, { aceptar = { minutos: 20 } } = {}) {
    const r = await comoAna("POST", "/pedidos", { ...carrito, idRegistro: `cc-${++numero}`, metodoPago: "TARJETA", propinaCentavos: 1000, ...extra });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    const { id } = r.datos.pedido;
    if (r.datos.pedido.metodoPago === "TARJETA") {
      const { idPreferencia } = await leerPago(id);
      await pagos.confirmarPago(simulado.simular(idPreferencia, true));
    }
    if (aceptar) assert.equal((await negocio("POST", `/pedidos/${id}/aceptar`, aceptar)).status, 200);
    return id;
  }
  const leerPago = (pedidoId) => prisma.pago.findUnique({ where: { pedidoId } });
  const ver = async (id) => (await comoAna("GET", `/pedidos/${id}`)).datos.pedido;
  const cancelar = (id, cargoCentavos) => comoAna("POST", `/pedidos/${id}/cancelar`, cargoCentavos === undefined ? {} : { cargoCentavos });
  const tomar = async (id) => assert.equal((await reparto("POST", `/pedidos/${id}/tomar`)).status, 200);
  const cambiar = (pedidoId, a, extra = {}) =>
    reparto("POST", "/sincronizar", { cambios: [{ idCambio: `c-${++numero}`, pedidoId, a, horaTelefono: reloj.toISOString(), ...extra }] });
  const devuelto = async (id) => (await simulado.consultarPago((await leerPago(id)).idPago)).devueltoCentavos;
  const corte = async () => (await negocio("GET", "/corte?semana=2026-12-14")).datos;
  const reporte = async () => (await admin("GET", "/reportes?desde=2026-12-14&hasta=2026-12-20")).datos;

  test("sin repartidor: paga la mitad y la cuota, y las cuentas cuadran", async () => {
    const id = await pedir();
    const antes = await ver(id);
    assert.deepEqual([antes.cancelable, antes.cancelacionConCargo], [false, { cargoCentavos: 15500, devolucionCentavos: 19000 }]);
    enviados.length = 0;
    const r = await cancelar(id, 15500);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const { pedido } = r.datos;
    assert.deepEqual(
      [pedido.estado, pedido.devolucion, pedido.cargo, pedido.cancelacionConCargo],
      ["CANCELADO", "PARTE_DEVUELTA", { cargoCentavos: 15500, devolucionCentavos: 19000, aSaldoCentavos: 0 }, null]
    );
    const pago = await leerPago(id);
    assert.deepEqual([pago.estado, pago.montoDevuelto.toFixed(2), await devuelto(id)], ["APROBADO", "190.00", 19000]);

    const c = await corte();
    assert.deepEqual([c.entregados.montoComidaCentavos, c.entregados.comisionCentavos, c.canceladosCobrados, c.pagoAlNegocioCentavos], [15000, 1500, 1, 13500]);
    const delNegocio = (await negocio("GET", `/pedidos/${id}`)).datos.pedido;
    assert.deepEqual([delNegocio.canceladoCobrado, delNegocio.cargoProductosCentavos, delNegocio.comisionRestauranteCentavos], [true, 15000, 1500]);
    const rep = await reporte();
    const procesador = rep.comisionesProcesadorCentavos;
    assert.ok(procesador > 0);
    assert.deepEqual([rep.ventasCentavos, rep.comisionesEnvioCentavos, rep.cuotasServicioCentavos, rep.utilidadCentavos], [15000, 0, 500, 2000 - procesador]);
    assert.equal(15500, c.pagoAlNegocioCentavos + rep.utilidadCentavos + procesador, "lo que pagó es lo que se reparte");
    assert.equal((await admin("GET", "/pedidos/pendientes")).datos.pedidos.length, 0, "no espera al administrador");
  });

  test("con repartidor en camino: también paga el envío, el repartidor lo cobra y se le avisa", async () => {
    const id = await pedir({ prioridad: true }); // $355
    await tomar(id);
    await prisma.sesion.updateMany({ where: { credencial: { repartidorId: repartidor.id } }, data: { origen: "APP", tokenPush: "tel-repartidor" } });
    assert.deepEqual((await ver(id)).cancelacionConCargo, { cargoCentavos: 18500, devolucionCentavos: 17000 });
    assert.equal((await cancelar(id, 18500)).status, 200);
    assert.equal(await devuelto(id), 17000, "con la propina y la prioridad");
    const buscar = () => enviados.find((a) => a.tokenPush === "tel-repartidor" && a.titulo === `Se canceló el pedido ${id}`);
    for (let i = 0; i < 100 && !buscar(); i++) await new Promise((r) => setTimeout(r, 20)); // sale después de responder
    const aviso = buscar();
    assert.match(aviso.texto, /Te pagamos tu envío/);
    const cuenta = (await reparto("GET", "/cuenta")).datos;
    assert.deepEqual([cuenta.pendienteCentavos, cuenta.cancelaciones], [-2700, [{ pedidoId: id, dia: "2026-12-14", causa: "DESISTIO", pagoCentavos: 2700, descuentoCentavos: 0 }]]);
    assert.equal((await reparto("GET", "/pedidos")).datos.pedidos.length, 0);
    const c = await corte();
    const rep = await reporte();
    assert.equal(rep.comisionesEnvioCentavos, 300);
    assert.equal(18500, c.pagoAlNegocioCentavos + 2700 + rep.utilidadCentavos + rep.comisionesProcesadorCentavos);
    // Lo recogió sin señal y apenas llega su cambio: se rechaza, como cuando cancela el negocio.
    assert.equal((await cambiar(id, "RECOGIDO")).datos.resultados[0].resultado, "RECHAZADO");
  });

  test("si un repartidor lo toma mientras decide, no se cancela y se le dice el cargo nuevo", async () => {
    const id = await pedir();
    await tomar(id);
    const r = await cancelar(id, 15500);
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /\$185\.00/);
    assert.deepEqual([(await ver(id)).estado, await devuelto(id)], ["ASIGNADO", 0]);
  });

  test("ya recogido no se puede; tampoco en efectivo, ni el pedido de otro cliente", async () => {
    const id = await pedir();
    await tomar(id);
    await cambiar(id, "RECOGIDO");
    assert.equal((await ver(id)).cancelacionConCargo, null);
    assert.equal((await cancelar(id, 18500)).status, 409);
    assert.equal((await ver(id)).estado, "RECOGIDO");

    const efectivo = await pedir({ metodoPago: "EFECTIVO" });
    assert.equal((await ver(efectivo)).cancelacionConCargo, null);
    assert.equal((await cancelar(efectivo, 15500)).status, 409);

    const otro = await pedir();
    const beto = await prisma.cliente.create({ data: { nombre: "Beto", telefono: "7472223344" } });
    assert.equal((await llamar("CLIENTE", beto.id, "POST", `/cliente/cuenta/pedidos/${otro}/cancelar`, { cargoCentavos: 15500 })).status, 404);
  });

  test("sin mandar el cargo nunca se cobra: antes de aceptar es gratis y después se niega", async () => {
    const id = await pedir();
    const r = await cancelar(id);
    assert.deepEqual([r.status, (await ver(id)).estado], [409, "PENDIENTE"]);
    assert.match(r.datos.error, /ya no se puede cancelar gratis/);
    for (const malo of [-1, 10.5, "15500", null]) assert.equal((await cancelar(id, malo)).status, 400, String(malo));

    const nuevo = await pedir({}, { aceptar: null });
    assert.deepEqual([(await ver(nuevo)).cancelable, (await ver(nuevo)).cancelacionConCargo], [true, null]);
    assert.equal((await cancelar(nuevo, 15500)).datos.pedido.estado, "CANCELADO");
    assert.deepEqual([(await leerPago(nuevo)).estado, await devuelto(nuevo)], ["REEMBOLSADO", 34500], "aunque mande el cargo, sigue siendo gratis");
  });

  test("dos toques, seguidos o a la vez, cobran una sola vez", async () => {
    const id = await pedir();
    const juntos = await Promise.all([cancelar(id, 15500), cancelar(id, 15500)]);
    assert.deepEqual(juntos.map((r) => r.status), [200, 200]);
    assert.equal((await cancelar(id, 15500)).status, 200);
    assert.equal((await leerPago(id)).montoDevuelto.toFixed(2), "190.00");
    assert.equal(await prisma.auditoria.count({ where: { accion: "CANCELADO CON CARGO" } }), 1);
    assert.equal(await prisma.auditoria.count({ where: { accion: "REEMBOLSO PARCIAL" } }), 1);
  });

  test("si la devolución falla se reintenta, y si se perdió la respuesta no se repite", async () => {
    const original = simulado.reembolsar;
    const id = await pedir();
    try {
      simulado.reembolsar = async () => { throw new Error("sin red"); };
      assert.equal((await cancelar(id, 15500)).datos.pedido.devolucion, "PARTE_EN_PROCESO");
      const { pedidos } = (await admin("GET", "/pedidos/pendientes")).datos;
      assert.deepEqual(pedidos.map((p) => [p.id, p.reembolsoPendiente, p.cargo]), [[id, true, { cargoCentavos: 15500, devolucionCentavos: 19000, aSaldoCentavos: 0 }]]);
      // Mercado Pago sí lo devolvió, pero la respuesta no llegó.
      simulado.reembolsar = async (...datos) => { await original(...datos); throw new Error("se cortó"); };
      await pagos.reintentarReembolsos();
      assert.equal((await ver(id)).devolucion, "PARTE_EN_PROCESO");
    } finally {
      simulado.reembolsar = original;
    }
    await pagos.reintentarReembolsos();
    await pagos.reintentarReembolsos();
    assert.deepEqual([(await ver(id)).devolucion, await devuelto(id)], ["PARTE_DEVUELTA", 19000]);
  });

  test("para recoger en el local: hasta que el negocio avisa que está listo", async () => {
    const recoger = { tipoEntrega: "RECOGER", direccionId: undefined, propinaCentavos: 0 };
    const id = await pedir(recoger); // $305
    assert.deepEqual((await ver(id)).cancelacionConCargo, { cargoCentavos: 15500, devolucionCentavos: 15000 });
    assert.equal((await cancelar(id, 15500)).status, 200);
    assert.equal((await negocio("POST", `/pedidos/${id}/no-recogido`, {})).status, 409);
    assert.equal((await corte()).pagoAlNegocioCentavos, 13500);

    const listo = await pedir(recoger);
    assert.equal((await negocio("POST", `/pedidos/${listo}/listo`, {})).status, 200);
    assert.equal((await ver(listo)).cancelacionConCargo, null);
    assert.equal((await cancelar(listo, 15500)).status, 409);
  });

  test("programado: gratis hasta que se ofrece a los repartidores; después, con cargo", async () => {
    const id = await pedir({ programadoPara: mx("14:30").toISOString() }, { aceptar: {} });
    assert.deepEqual([(await ver(id)).cancelable, (await ver(id)).cancelacionConCargo], [true, null]);
    reloj = mx("13:45");
    await vencerPedidos(prisma, reloj, { pagos });
    const p = await ver(id);
    assert.deepEqual([p.cancelable, p.cancelacionConCargo.cargoCentavos], [false, 15500]);
    assert.equal((await cancelar(id, 15500)).status, 200);
  });

  test("con cupón: el cargo es el mismo y el uso se devuelve; si no lo cubre, no se puede", async () => {
    const dia = new Date("2026-12-14");
    const cupon = (codigo, monto) => prisma.cupon.create({ data: { codigo, tipo: "MONTO", monto, inicio: dia, fin: dia, usosTotales: 5 } });
    await cupon("MENOS50", "50.00");
    await cupon("MENOS300", "300.00");
    const id = await pedir({ cupon: "MENOS50" }); // pagó $295
    assert.deepEqual((await ver(id)).cancelacionConCargo, { cargoCentavos: 15500, devolucionCentavos: 14000 });
    assert.equal((await cancelar(id, 15500)).status, 200);
    assert.equal((await reporte()).cuponesCentavos, 0);
    assert.equal((await comoAna("POST", "/cotizar", { ...carrito, cupon: "MENOS50" })).datos.cotizacion.errorCupon, null);

    const caro = await pedir({ cupon: "MENOS300" }); // pagó $45
    assert.equal((await ver(caro)).cancelacionConCargo, null);
    assert.equal((await cancelar(caro, 15500)).status, 409);
  });

  test("el porcentaje es el del momento de pedir; los pedidos sin él no se cancelan con cargo", async () => {
    const id = await pedir();
    assert.equal((await admin("PATCH", "/parametros", { cargoCancelacionPorcentaje: 100 })).datos.parametros.cargoCancelacionPorcentaje, 100);
    assert.equal((await ver(id)).cancelacionConCargo.cargoCentavos, 15500);
    assert.equal((await comoAna("POST", "/cotizar", carrito)).datos.cotizacion.cargoCancelacionPorcentaje, 100);
    assert.equal((await ver(await pedir())).cancelacionConCargo.cargoCentavos, 30500);

    await prisma.pedido.update({ where: { id }, data: { porcentajeCancelacion: null } });
    assert.equal((await ver(id)).cancelacionConCargo, null);
    assert.equal((await cancelar(id, 15500)).status, 409);
  });

  test("ya en un corte guardado, el monto es el que pagó el cliente", async () => {
    await cancelar(await pedir(), 15500);
    reloj = new Date("2026-12-21T18:00:00Z");
    const generado = await admin("POST", "/cortes", { restauranteId: restaurante.id, semana: "2026-12-14" });
    assert.deepEqual([generado.status, generado.datos.corte.pagoAlNegocioCentavos], [201, 13500]);
    assert.equal((await corte()).entregados.montoComidaCentavos, 15000);
  });
});
