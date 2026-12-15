// Pedidos que el cliente recoge en el negocio y pedidos que recibe otra persona. Los dos, solo con tarjeta.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { crearRutas } = require("../../src/rutasMapa");
const { crearPagos } = require("../../src/pagos");
const { crearSimulado } = require("../../src/pagos/simulado");
const { vencerPedidos } = require("../../src/vencimientos");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo } = require("../ayudantes/baseDatos");

// Lunes. Las horas son de México (UTC-6).
const mx = (hora) => new Date(`2026-12-14T${hora}:00-06:00`);
const HORARIO = { 1: [["09:00", "20:00"]] };
const NEGOCIO = { latitud: "17.666000", longitud: "-99.380000" };
const CASA = { latitud: 17.6795, longitud: -99.38 }; // 1.95 km: envío de $30

describe("recoger en el local y otra persona que recibe, en pedimo_test", () => {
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
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: true, abierto: true, aceptaRecoger: true, horario: HORARIO, ...NEGOCIO } });
    ana = await prisma.cliente.create({ data: { nombre: "Ana López", telefono: "7471112233" } });
    casa = await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: "Casa", direccion: "Calle 5", ...CASA } });
    const producto = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Barbacoa", precio: "300.00" } });
    carrito = { restauranteId: restaurante.id, productos: [{ productoId: producto.id, cantidad: 1 }] };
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
  const pedir = (extra = {}) => comoAna("POST", "/pedidos", { ...carrito, idRegistro: `rec-${++numero}`, ...extra });
  const negocio = (metodo, ruta, cuerpo) => llamar("RESTAURANTE", restaurante.id, metodo, `/restaurante${ruta}`, cuerpo);
  const reparto = (metodo, ruta, cuerpo) => llamar("REPARTIDOR", repartidor.id, metodo, `/repartidor${ruta}`, cuerpo);
  const admin = (metodo, ruta, cuerpo) => llamar("ADMINISTRADOR", undefined, metodo, `/admin${ruta}`, cuerpo);

  const RECEPTOR = { nombre: "Beto Ruiz", telefono: "747 222 3344" };
  const leer = (id) => prisma.pedido.findUnique({ where: { id } });

  /** Pide con tarjeta, paga y, si se pide, el negocio acepta. */
  async function pedirPagado(extra = {}, { aceptado = true } = {}) {
    const r = await pedir({ metodoPago: "TARJETA", ...extra });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    const { id } = r.datos.pedido;
    const { idPreferencia } = await prisma.pago.findUnique({ where: { pedidoId: id } });
    await pagos.confirmarPago(simulado.simular(idPreferencia, true));
    if (aceptado) assert.equal((await negocio("POST", `/pedidos/${id}/aceptar`, { minutos: 20 })).status, 200);
    return id;
  }
  const recoger = (opciones) => pedirPagado({ tipoEntrega: "RECOGER" }, opciones);
  const accion = (id, nombre, cuerpo = {}) => negocio("POST", `/pedidos/${id}/${nombre}`, cuerpo);

  /** Listo, y una hora después el negocio dice que nadie pasó. */
  async function sinRecoger() {
    const id = await recoger();
    await accion(id, "listo");
    reloj = mx("11:00");
    assert.equal((await accion(id, "no-recogido")).status, 200);
    return id;
  }

  test("de pedir a recoger: sin envío, sin repartidores y con la clave", async () => {
    const { cotizacion } = (await comoAna("POST", "/cotizar", { ...carrito, tipoEntrega: "RECOGER" })).datos;
    assert.deepEqual(
      [cotizacion.tarifaClienteCentavos, cotizacion.cargoPrioridadCentavos, cotizacion.totalCentavos, cotizacion.horasParaProgramar, cotizacion.motivoSinEfectivo],
      [0, 0, 30_500, [], "Para recoger en el local se paga con tarjeta"]
    );
    const id = await pedirPagado({ tipoEntrega: "RECOGER", totalCentavos: cotizacion.totalCentavos });
    const guardado = await leer(id);
    assert.deepEqual(
      ["tarifaCliente", "pagoRepartidor", "comisionEnvio", "comisionRestaurante", "cuotaServicio"].map((c) => guardado[c].toFixed(2)),
      ["0.00", "0.00", "0.00", "30.00", "5.00"]
    );
    assert.equal((await reparto("GET", "/pedidos/disponibles")).datos.pedidos.length, 0);
    assert.equal((await reparto("POST", `/pedidos/${id}/tomar`)).status, 409);

    // Nadie lo toma, y no por eso se avisa ni se cancela.
    reloj = mx("10:40");
    const { sinTomar, porAvisar } = await vencerPedidos(prisma, reloj, { pagos });
    assert.deepEqual([sinTomar, porAvisar], [[], []]);

    const listo = (await accion(id, "listo")).datos;
    assert.deepEqual([listo.repetido, listo.pedido.listoEn, listo.pedido.noRecogidoDesde], [false, reloj.toISOString(), mx("11:40").toISOString()]);
    assert.equal((await accion(id, "listo")).datos.repetido, true);

    const { pedido } = (await comoAna("GET", `/pedidos/${id}`)).datos;
    assert.deepEqual([pedido.tipoEntrega, pedido.recogerAntesDe, pedido.cancelable, pedido.claveEntrega], ["RECOGER", mx("11:40").toISOString(), false, guardado.claveEntrega]);
    assert.equal(listo.pedido.claveEntrega, undefined, "el negocio no ve la clave");

    const entregado = (await accion(id, "entregar", { claveEntrega: guardado.claveEntrega })).datos;
    assert.equal(entregado.pedido.estado, "ENTREGADO");
    assert.equal((await accion(id, "entregar", { claveEntrega: guardado.claveEntrega })).datos.repetido, true);
    assert.equal((await comoAna("POST", `/pedidos/${id}/calificacion`, { negocio: 5 })).status, 201);
  });

  test("$300 recogidos: el negocio cobra $270 en su corte y Pedimo gana $35 menos la comisión de la tarjeta", async () => {
    const id = await recoger();
    const { claveEntrega } = await leer(id);
    await accion(id, "entregar", { claveEntrega });
    const corte = (await negocio("GET", "/corte?semana=2026-12-14")).datos;
    assert.deepEqual([corte.pagoAlNegocioCentavos, corte.aPagarCentavos], [27_000, 0]);
    const reporte = (await admin("GET", "/reportes?desde=2026-12-14&hasta=2026-12-14")).datos;
    assert.deepEqual([reporte.comisionesRestauranteCentavos, reporte.comisionesEnvioCentavos, reporte.cuotasServicioCentavos], [3_000, 0, 500]);
    assert.equal(reporte.utilidadCentavos, 3_500 - reporte.comisionesProcesadorCentavos);
  });

  test("tres claves incorrectas la bloquean y el administrador la desbloquea", async () => {
    const id = await recoger();
    const { claveEntrega } = await leer(id);
    const mala = claveEntrega === "0000" ? "1111" : "0000";
    for (const bloqueada of [false, false, true]) {
      const r = await accion(id, "entregar", { claveEntrega: mala });
      assert.deepEqual([r.status, r.datos.claveBloqueada], [409, bloqueada]);
    }
    assert.equal((await accion(id, "entregar", { claveEntrega })).status, 409, "bloqueada, ni la correcta sirve");
    assert.equal((await admin("POST", `/pedidos/${id}/desbloquear`)).status, 200);
    assert.equal((await accion(id, "entregar", { claveEntrega })).status, 200);
    const fallos = await prisma.auditoria.findMany({ where: { entidad: "Pedido", entidadId: String(id), accion: { startsWith: "CLAVE_INCORRECTA" } } });
    assert.deepEqual(fallos.map((f) => f.usuario), Array(3).fill(`restaurante:${restaurante.id}`));
  });

  test("no recogido: solo una hora después de estar listo", async () => {
    const id = await recoger();
    assert.equal((await accion(id, "no-recogido")).status, 409, "todavía no está listo");
    await accion(id, "listo");
    reloj = mx("10:59");
    assert.equal((await accion(id, "no-recogido")).status, 409);
    reloj = mx("11:00");
    const { pedido } = (await accion(id, "no-recogido")).datos;
    assert.deepEqual([pedido.estado, pedido.canceladoCobrado, pedido.revision], ["CANCELADO", false, "EN_REVISION"]);
    const corte = (await negocio("GET", "/corte?semana=2026-12-14")).datos;
    assert.deepEqual([corte.pagoAlNegocioCentavos, corte.cancelados.pedidos], [0, 1], "se paga hasta saber qué pasó");
    assert.equal((await accion(id, "no-recogido")).datos.repetido, true);
    assert.equal((await comoAna("GET", `/pedidos/${id}`)).datos.pedido.devolucion, "EN_REVISION");
    assert.equal((await prisma.pago.findUnique({ where: { pedidoId: id } })).estado, "APROBADO", "el pago espera la decisión");
  });

  test("no recogido por causa del cliente: no se le devuelve y el negocio cobra", async () => {
    const id = await sinRecoger();
    const [pendiente] = (await admin("GET", "/pedidos/pendientes")).datos.pedidos;
    assert.deepEqual(pendiente.opciones.map((o) => [o.causa, o.devolucionClienteCentavos, o.pagoNegocioCentavos, o.pagoRepartidorCentavos, o.perdidaPedimoCentavos]), [
      ["CLIENTE", 0, 27_000, 0, 0],
      ["NEGOCIO", 30_500, 0, 0, 0],
      ["SIN_RESPONSABLE", 30_500, 27_000, 0, 27_000],
    ]);
    assert.equal((await admin("POST", `/pedidos/${id}/resolver`, { causa: "CLIENTE", motivo: "No llegó" })).status, 200);
    assert.equal((await comoAna("GET", `/pedidos/${id}`)).datos.pedido.devolucion, "NO_APLICA");
    assert.equal((await prisma.pago.findUnique({ where: { pedidoId: id } })).estado, "APROBADO");
    assert.equal((await negocio("GET", "/corte?semana=2026-12-14")).datos.pagoAlNegocioCentavos, 27_000);
    const reporte = (await admin("GET", "/reportes?desde=2026-12-14&hasta=2026-12-14")).datos;
    assert.equal(reporte.utilidadCentavos, 3_500 - reporte.comisionesProcesadorCentavos);
  });

  test("no recogido sin responsable: se devuelve todo y lo absorbe Pedimo", async () => {
    const id = await sinRecoger();
    assert.equal((await admin("POST", `/pedidos/${id}/resolver`, { causa: "REPARTIDOR", motivo: "x" })).status, 409, "no hubo repartidor");
    assert.equal((await admin("POST", `/pedidos/${id}/resolver`, { causa: "SIN_RESPONSABLE", motivo: "El local cerró antes" })).status, 200);
    assert.equal((await prisma.pago.findUnique({ where: { pedidoId: id } })).estado, "REEMBOLSADO");
    assert.equal((await negocio("GET", "/corte?semana=2026-12-14")).datos.pagoAlNegocioCentavos, 27_000);
    assert.equal((await admin("GET", "/reportes?desde=2026-12-14&hasta=2026-12-14")).datos.perdidasCancelacionCentavos, 27_000);
  });

  test("no recogido por falla del negocio: se devuelve todo, y no cobra ni paga comisión", async () => {
    const id = await sinRecoger();
    const resolver = (causa) => admin("POST", `/pedidos/${id}/resolver`, { causa, motivo: "El local cerró antes" });
    assert.equal((await resolver("NEGOCIO")).status, 200);
    assert.equal((await resolver("NEGOCIO")).datos.repetido, true);
    assert.equal((await resolver("CLIENTE")).status, 409, "ya no se cambia");
    assert.equal((await prisma.pago.findUnique({ where: { pedidoId: id } })).estado, "REEMBOLSADO");
    assert.equal((await comoAna("GET", `/pedidos/${id}`)).datos.pedido.devolucion, "DEVUELTA");
    const { pedido } = (await negocio("GET", `/pedidos/${id}`)).datos;
    assert.deepEqual([pedido.canceladoCobrado, pedido.revision], [false, "FALLA_NEGOCIO"]);
    const corte = (await negocio("GET", "/corte?semana=2026-12-14")).datos;
    assert.deepEqual([corte.pagoAlNegocioCentavos, corte.comisionCentavos, corte.cancelados.pedidos, corte.canceladosCobrados], [0, 0, 1, 0]);
    const reporte = (await admin("GET", "/reportes?desde=2026-12-14&hasta=2026-12-14")).datos;
    assert.deepEqual([reporte.ventasCentavos, reporte.perdidasCancelacionCentavos, reporte.cuotasServicioCentavos], [0, 0, 0]);
  });

  test("la falla del negocio: no si ya se le pagó, ni a domicilio", async () => {
    const id = await sinRecoger();
    const corte = await prisma.corte.create({ data: { restauranteId: restaurante.id, periodoInicio: new Date("2026-12-07"), periodoFin: new Date("2026-12-13"), comisionTotal: "30.00" } });
    await prisma.pedido.update({ where: { id }, data: { corteId: corte.id } });
    const r = await admin("POST", `/pedidos/${id}/resolver`, { causa: "NEGOCIO", motivo: "Cerró antes" });
    assert.deepEqual([r.status, (await leer(id)).porResolver], [409, true]);
    assert.equal((await admin("POST", `/pedidos/${id}/resolver`, { causa: "CLIENTE", motivo: "No llegó" })).status, 200);
    await assert.rejects(prisma.pedido.update({ where: { id }, data: { tipoEntrega: "ENVIO", repartidorId: repartidor.id, causaCancelacion: "NEGOCIO" } }), /pedidos_causa_negocio_check/);
  });

  test("resuelto después del corte de su semana: se paga en el siguiente", async () => {
    const otro = await recoger();
    await accion(otro, "entregar", { claveEntrega: (await leer(otro)).claveEntrega });
    const id = await sinRecoger();
    reloj = new Date("2026-12-21T16:00:00Z");
    assert.equal((await admin("POST", "/cortes", { restauranteId: restaurante.id, semana: "2026-12-14" })).status, 201);
    assert.equal((await negocio("GET", "/corte?semana=2026-12-14")).datos.pagoAlNegocioCentavos, 27_000, "solo el entregado");
    await admin("POST", `/pedidos/${id}/resolver`, { causa: "CLIENTE", motivo: "No llegó" });
    assert.equal((await negocio("GET", "/corte?semana=2026-12-21")).datos.pagoAlNegocioCentavos, 27_000);
  });

  test("el negocio lo cancela antes de entregarlo: se devuelve el pago y no cobra", async () => {
    const id = await recoger();
    assert.equal((await accion(id, "cancelar", { motivo: "Se acabó" })).status, 200);
    assert.equal((await prisma.pago.findUnique({ where: { pedidoId: id } })).estado, "REEMBOLSADO");
    assert.equal((await accion(id, "listo")).status, 409);
    assert.equal((await negocio("GET", "/corte?semana=2026-12-14")).datos.pagoAlNegocioCentavos, 0);
  });

  test("recoger se rechaza en efectivo, con extras del envío, o si el negocio no lo ofrece", async () => {
    const tarjeta = { tipoEntrega: "RECOGER", metodoPago: "TARJETA" };
    assert.equal((await pedir({ tipoEntrega: "RECOGER" })).status, 409, "efectivo");
    assert.equal((await pedir({ ...tarjeta, tipoEntrega: "DRON" })).status, 400);
    for (const extra of [{ propinaCentavos: 1000 }, { prioridad: true }, { programadoPara: mx("14:30").toISOString() }, { receptor: RECEPTOR }]) {
      assert.equal((await pedir({ ...tarjeta, ...extra })).status, 400, JSON.stringify(extra));
    }
    await negocio("PATCH", "/tienda", { aceptaRecoger: false });
    assert.equal((await pedir(tarjeta)).status, 409);
    assert.equal(await prisma.pedido.count(), 0);
  });

  test("listo, entregar y no-recogido: solo en los suyos, aceptados y que se recogen", async () => {
    const sinAceptar = await recoger({ aceptado: false });
    assert.equal((await accion(sinAceptar, "listo")).status, 409);
    assert.equal((await accion(sinAceptar, "entregar", { claveEntrega: "12" })).status, 400);
    assert.equal((await accion(999_999, "listo")).status, 404);
    const envio = await pedirPagado({ direccionId: casa.id });
    assert.equal((await accion(envio, "entregar", { claveEntrega: (await leer(envio)).claveEntrega })).status, 409);
    const otro = await prisma.restaurante.create({ data: { nombre: "Otro", direccion: "x", contacto: "7470000001" } });
    assert.equal((await llamar("RESTAURANTE", otro.id, "POST", `/restaurante/pedidos/${sinAceptar}/listo`, {})).status, 404);
  });

  test("sin pago con tarjeta no se ofrece recoger en ninguna parte", async () => {
    const sinTarjeta = crearApp(prisma, { ahora: () => reloj, rutas: crearRutas({ modo: "linea" }) }).listen(0);
    await new Promise((r) => sinTarjeta.once("listening", r));
    const con = base;
    try {
      const ver = async () => (await (await fetch(`${base}/catalogo/negocios/${restaurante.id}`)).json()).negocio.recoger;
      assert.equal(await ver(), true);
      base = `http://127.0.0.1:${sinTarjeta.address().port}/api`;
      assert.equal(await ver(), false);
      assert.equal((await negocio("GET", "/tienda")).datos.tienda.puedeRecoger, false);
      assert.equal((await negocio("PATCH", "/tienda", { aceptaRecoger: true })).status, 409);
      assert.equal((await comoAna("POST", "/cotizar", { ...carrito, tipoEntrega: "RECOGER" })).status, 409);
    } finally {
      base = con;
      await new Promise((r) => sinTarjeta.close(r));
    }
  });

  test("lo recibe otra persona: la ve el repartidor al tomarlo, y quien compró conserva la clave", async () => {
    const envio = { direccionId: casa.id, receptor: RECEPTOR };
    assert.equal((await pedir(envio)).status, 409, "en efectivo no");
    assert.equal((await pedir({ ...envio, metodoPago: "TARJETA", receptor: { nombre: "Beto" } })).status, 400);
    const id = await pedirPagado(envio);
    const receptor = { nombre: "Beto Ruiz", telefono: "7472223344" };
    const [disponible] = (await reparto("GET", "/pedidos/disponibles")).datos.pedidos;
    assert.equal(JSON.stringify(disponible).includes("Beto"), false, "antes de tomarlo no hay datos personales");
    assert.deepEqual((await reparto("POST", `/pedidos/${id}/tomar`)).datos.pedido.receptor, receptor);
    const { pedido } = (await comoAna("GET", `/pedidos/${id}`)).datos;
    assert.deepEqual([pedido.receptor, /^\d{4}$/.test(pedido.claveEntrega)], [receptor, true]);
    assert.equal(JSON.stringify((await negocio("GET", `/pedidos/${id}`)).datos).includes("Beto"), false, "el negocio no lo necesita");
  });
});
