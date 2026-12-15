// Pedidos programados para más tarde, el mismo día: del cliente al repartidor, con sus plazos.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { crearRutas } = require("../../src/rutasMapa");
const { crearPagos } = require("../../src/pagos");
const { crearSimulado } = require("../../src/pagos/simulado");
const { vencerPedidos, MOTIVO_SIN_REPARTIDOR, MOTIVO_SIN_RESPUESTA } = require("../../src/vencimientos");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo } = require("../ayudantes/baseDatos");

// Lunes. Las horas son de México (UTC-6).
const mx = (hora) => new Date(`2026-12-14T${hora}:00-06:00`);
const HORARIO = { 1: [["09:00", "20:00"]] };
const NEGOCIO = { latitud: "17.666000", longitud: "-99.380000" };
const CASA = { latitud: 17.6795, longitud: -99.38 }; // 1.95 km: envío de $30

describe("pedidos programados en pedimo_test", () => {
  let prisma;
  let servidor;
  let reloj;
  const enviados = [];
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
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: true, abierto: true, horario: HORARIO, ...NEGOCIO } });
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

  async function programar(hora, extra = {}) {
    const r = await pedir({ programadoPara: mx(hora).toISOString(), ...extra });
    // Prisma pone la hora real: los plazos se miden con la de la prueba.
    if (r.status === 201) await prisma.pedido.update({ where: { id: r.datos.pedido.id }, data: { creadoEn: reloj, actualizadoEn: reloj } });
    return r;
  }
  const aceptar = (id, cuerpo = {}) => negocio("POST", `/pedidos/${id}/aceptar`, cuerpo);
  const disponibles = async () => (await reparto("GET", "/pedidos/disponibles")).datos.pedidos.map((p) => p.id);
  const vencer = (hora) => {
    reloj = mx(hora);
    return vencerPedidos(prisma, reloj, { pagos });
  };
  const ids = (lista) => lista.map((p) => p.id);
  const leer = (id) => prisma.pedido.findUnique({ where: { id } });

  test("de programar a ofrecerlo: nadie lo toma antes de 45 minutos, y sus plazos empiezan ahí", async () => {
    const { cotizacion } = (await comoAna("POST", "/cotizar", carrito)).datos;
    assert.equal(cotizacion.horasParaProgramar[0], mx("11:00").toISOString());
    assert.equal(cotizacion.horasParaProgramar.at(-1), mx("20:00").toISOString());
    const r = await programar("14:30", { totalCentavos: cotizacion.totalCentavos });
    assert.equal(r.status, 201);
    const { id } = r.datos.pedido;
    assert.equal(r.datos.pedido.programadoPara, mx("14:30").toISOString());
    assert.equal((await leer(id)).dia.toISOString().slice(0, 10), "2026-12-14");

    const aceptado = (await aceptar(id)).datos.pedido; // sin minutos: la hora ya está fijada
    assert.deepEqual([aceptado.estado, aceptado.apartado, aceptado.listoEstimado], ["PENDIENTE", true, mx("14:15").toISOString()]);
    assert.deepEqual(await disponibles(), []);
    assert.equal((await reparto("POST", `/pedidos/${id}/tomar`)).status, 409);

    let v = await vencer("13:44");
    assert.deepEqual([v.ofrecidos, v.porAvisar, v.sinTomar], [[], [], []], "los 5 y los 20 minutos todavía no cuentan");
    assert.deepEqual(ids((await vencer("13:45")).ofrecidos), [id]);
    assert.deepEqual((await vencer("13:46")).ofrecidos, [], "una sola vez");
    assert.deepEqual(await disponibles(), [id]);
    assert.deepEqual(ids((await vencer("13:50")).porAvisar), [id]);
    const tomado = await reparto("POST", `/pedidos/${id}/tomar`);
    assert.equal(tomado.status, 200);
    assert.equal(tomado.datos.pedido.programadoPara, mx("14:30").toISOString());
  });

  test("ya ofrecido, sin repartidor se cancela a los 20 minutos", async () => {
    const { id } = (await programar("14:30")).datos.pedido;
    await aceptar(id);
    await vencer("13:45");
    assert.deepEqual((await vencer("14:04")).sinTomar, []);
    assert.deepEqual(ids((await vencer("14:05")).sinTomar), [id]);
    assert.equal((await leer(id)).motivoCancelacion, MOTIVO_SIN_REPARTIDOR);
  });

  test("si el negocio acepta cuando falta poco, se ofrece de una vez", async () => {
    const { id } = (await programar("11:00")).datos.pedido;
    reloj = mx("10:20");
    assert.equal((await aceptar(id)).datos.pedido.apartado, false);
    assert.deepEqual(await disponibles(), [id]);
  });

  test("con el negocio cerrado se puede programar, y sus 10 minutos cuentan desde que abre", async () => {
    reloj = mx("07:00");
    assert.equal((await pedir()).status, 409, "lo antes posible, no");
    const catalogo = async () => (await (await fetch(`${base}/catalogo/negocios/${restaurante.id}`)).json()).negocio;
    const n = await catalogo();
    assert.deepEqual([n.abierto, n.programable], [false, true]);
    assert.equal((await programar("09:30")).status, 409, "abre a las 9: no alcanza");
    const { id } = (await programar("10:00")).datos.pedido;
    assert.deepEqual((await vencer("09:09")).rechazados, []);
    assert.deepEqual(ids((await vencer("09:10")).rechazados), [id]);
    assert.equal((await leer(id)).motivoRechazo, MOTIVO_SIN_RESPUESTA);

    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { abierto: false } });
    assert.equal((await catalogo()).programable, false);
    assert.equal((await programar("14:00")).status, 409, "apagó su tienda");
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { abierto: true, horario: null } });
    assert.equal((await programar("14:00")).status, 409, "no tiene horario");
  });

  test("solo hoy, a una de las horas que se ofrecen", async () => {
    for (const mal of ["14:30", "2026-12-14", 5, "2026-99-99T10:00:00Z", {}]) assert.equal((await pedir({ programadoPara: mal })).status, 400, String(mal));
    for (const programadoPara of ["2026-12-15T16:00:00.000Z", "2026-12-21T18:00:00.000Z", mx("10:30").toISOString(), mx("14:10").toISOString(), mx("20:30").toISOString()]) {
      const r = await pedir({ programadoPara });
      assert.equal(r.status, 409, programadoPara);
      assert.match(r.datos.error, /Elige otra de hoy/);
    }
    assert.equal(await prisma.pedido.count(), 0);
    reloj = mx("10:08"); // eligió a las 10:00 y confirmó 8 minutos después
    assert.equal((await programar("11:00")).status, 201);
  });

  test("el cliente lo cancela gratis hasta que se ofrece; con tarjeta se le devuelve", async () => {
    const { pedido } = (await programar("14:30", { metodoPago: "TARJETA" })).datos;
    const pago = await prisma.pago.findUnique({ where: { pedidoId: pedido.id } });
    await pagos.confirmarPago(simulado.simular(pago.idPreferencia, true));
    await aceptar(pedido.id);
    assert.equal((await comoAna("GET", `/pedidos/${pedido.id}`)).datos.pedido.cancelable, true);
    const cancelado = await comoAna("POST", `/pedidos/${pedido.id}/cancelar`);
    assert.deepEqual([cancelado.status, cancelado.datos.pedido.estado], [200, "CANCELADO"]);
    assert.equal((await prisma.pago.findUnique({ where: { pedidoId: pedido.id } })).estado, "REEMBOLSADO");
    assert.deepEqual((await vencer("13:45")).ofrecidos, []);

    reloj = mx("10:00");
    const otro = (await programar("14:30")).datos.pedido;
    await aceptar(otro.id);
    await vencer("13:45");
    assert.equal((await comoAna("GET", `/pedidos/${otro.id}`)).datos.pedido.cancelable, false);
    const tarde = await comoAna("POST", `/pedidos/${otro.id}/cancelar`);
    assert.equal(tarde.status, 409);
    assert.match(tarde.datos.error, /ya prepara tu pedido/);
  });

  test("uno para ahora sigue igual: pide los minutos y se ofrece al aceptarlo", async () => {
    const { id } = (await pedir()).datos.pedido;
    assert.equal((await aceptar(id)).status, 400);
    const { pedido } = (await aceptar(id, { minutos: 20 })).datos;
    assert.deepEqual([pedido.apartado, pedido.programadoPara], [false, null]);
    assert.deepEqual(await disponibles(), [id]);
  });
});
