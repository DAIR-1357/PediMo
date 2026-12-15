// Pago con tarjeta de los pedidos de la app, con el procesador simulado y con Mercado Pago falso (sin red).

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { leerIne } = require("../../src/ine");
const { crearPagos } = require("../../src/pagos");
const { crearSimulado } = require("../../src/pagos/simulado");
const { firmaValida, crearMercadoPago } = require("../../src/pagos/mercadoPago");
const { leerPagos } = require("../../src/pagos/configuracion");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar } = require("../ayudantes/baseDatos");

const NEGOCIO = { latitud: "17.666000", longitud: "-99.380000" };
const CASA = { latitud: 17.676, longitud: -99.38 };

test("leerPagos: apagado por omisión; mercadopago exige token, secreto y URL pública", () => {
  assert.equal(leerPagos({}).modo, "apagado");
  assert.match(leerPagos({ PEDIMO_PAGOS: "mercadopago" }).problema, /PEDIMO_MP_TOKEN, PEDIMO_MP_SECRETO_WEBHOOK, PEDIMO_URL_API/);
  assert.match(leerPagos({ PEDIMO_PAGOS: "simulado", NODE_ENV: "production" }).problema, /solo para desarrollo/);
  assert.match(leerPagos({ PEDIMO_PAGOS: "paypal" }).problema, /PEDIMO_PAGOS/);
});

test("firmaValida: HMAC del manifiesto de Mercado Pago", () => {
  const secreto = "secreto-de-prueba";
  const ts = "1742505638683";
  const v1 = crypto.createHmac("sha256", secreto).update(`id:123456;request-id:req-1;ts:${ts};`).digest("hex");
  assert.equal(firmaValida({ firma: `ts=${ts},v1=${v1}`, idSolicitud: "req-1", idDato: "123456", secreto }), true);
  assert.equal(firmaValida({ firma: `ts=${ts},v1=${v1}`, idSolicitud: "req-2", idDato: "123456", secreto }), false);
  assert.equal(firmaValida({ firma: `ts=${ts},v1=${"0".repeat(64)}`, idSolicitud: "req-1", idDato: "123456", secreto }), false);
  assert.equal(firmaValida({ firma: "basura", idSolicitud: "req-1", idDato: "123456", secreto }), false);
});

test("Mercado Pago: preferencia con el total en pesos, sin efectivo en tienda; consulta y comisión", async () => {
  const llamadas = [];
  const consultar = async (url, opciones) => {
    llamadas.push({ url, opciones });
    if (url.endsWith("/checkout/preferences")) return { ok: true, json: async () => ({ id: "pref-1", init_point: "https://mp/pagar" }) };
    return {
      ok: true,
      json: async () => ({ id: 99, status: "approved", external_reference: "7", currency_id: "MXN", transaction_amount: 325, fee_details: [{ amount: 11.34 }, { amount: 1.81 }] }),
    };
  };
  const mp = crearMercadoPago({ token: "tok", urlApp: "https://pedimo.mx", urlApi: "https://api.pedimo.mx" }, { consultar });
  const pref = await mp.crearPreferencia({ pedidoId: 7, negocio: "Fonda", totalCentavos: 32500, ahora: new Date("2026-12-14T18:00:00Z") });
  assert.deepEqual(pref, { idPreferencia: "pref-1", url: "https://mp/pagar" });
  const cuerpo = JSON.parse(llamadas[0].opciones.body);
  assert.equal(cuerpo.items[0].unit_price, 325);
  assert.equal(cuerpo.external_reference, "7");
  assert.equal(cuerpo.notification_url, "https://api.pedimo.mx/api/pagos/webhook");
  assert.deepEqual(cuerpo.payment_methods.excluded_payment_types, [{ id: "ticket" }, { id: "atm" }]);
  assert.equal(llamadas[0].opciones.headers.Authorization, "Bearer tok");
  assert.deepEqual(await mp.consultarPago("99"), { idPago: "99", estado: "APROBADO", pedidoId: 7, moneda: "MXN", totalCentavos: 32500, comisionCentavos: 1315, devueltoCentavos: 0 });
  assert.equal(await crearMercadoPago({ token: "tok" }, { consultar: async () => ({ ok: true, json: async () => ({ init_point: "https://mp/pagar" }) }) }).urlDe("pref-1"), "https://mp/pagar");
});

describe("pagos con tarjeta en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ahora;
  let negocio;
  let taco;
  let ana;
  let casa;
  let simulado;
  let pagos;
  let errores;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma);
    simulado = crearSimulado({ urlApp: "http://app" });
    pagos = crearPagos({ modo: "simulado" }, prisma, { procesador: simulado, registrarError: (m) => errores.push(m) });
    servidor = crearApp(prisma, { ahora: () => ahora, pagos }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    ahora = new Date("2026-12-14T18:00:00Z");
    errores = [];
    await limpiarTablas(prisma);
    negocio = await prisma.restaurante.create({ data: { nombre: "Fonda", direccion: "Centro", contacto: "Rosa", recibePedidosApp: true, abierto: true, ...NEGOCIO } });
    taco = await prisma.productoMenu.create({ data: { restauranteId: negocio.id, nombre: "Taco", precio: "150.00" } });
    ana = await prisma.cliente.create({ data: { nombre: "Ana", telefono: "7471112233" } });
    casa = await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: "Casa", direccion: "Calle 5", ...CASA } });
  });

  async function llamar(ruta, { rol, id, cuerpo, metodo } = {}) {
    const r = await fetch(base + ruta, {
      method: metodo ?? (cuerpo === undefined ? "GET" : "POST"),
      headers: { ...(rol ? await autorizar(prisma, rol, id) : {}), ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, datos: JSON.parse(texto), texto };
  }
  const pedirConTarjeta = (idRegistro = "t-1") =>
    llamar("/cliente/cuenta/pedidos", {
      rol: "CLIENTE", id: ana.id,
      cuerpo: { idRegistro, restauranteId: negocio.id, direccionId: casa.id, productos: [{ productoId: taco.id, cantidad: 2 }], metodoPago: "TARJETA" },
    });
  const idPreferencia = (url) => url.split("/").pop();

  test("con tarjeta: nace PAGO_PENDIENTE; aprobado pasa a POR_CONFIRMAR y el repartidor no cobra ni paga la comida", async () => {
    const cot = await llamar("/cliente/cuenta/cotizar", { rol: "CLIENTE", id: ana.id, cuerpo: { restauranteId: negocio.id, direccionId: casa.id, productos: [{ productoId: taco.id, cantidad: 2 }] } });
    assert.equal(cot.datos.cotizacion.tarjetaDisponible, true);

    const r = await pedirConTarjeta();
    assert.equal(r.status, 201, r.texto);
    assert.equal(r.datos.pedido.estado, "PAGO_PENDIENTE");
    assert.match(r.datos.urlPago, /^http:\/\/app\/#\/c\/pago-simulado\/sim-/);
    const pago = await prisma.pago.findUnique({ where: { pedidoId: r.datos.pedido.id } });
    assert.equal(String(pago.monto), "330", "incluye la cuota de servicio");

    // El negocio no puede aceptarlo mientras no esté pagado.
    assert.equal((await llamar(`/restaurante/pedidos/${r.datos.pedido.id}/aceptar`, { rol: "RESTAURANTE", id: negocio.id, cuerpo: { minutos: 10 } })).status, 409);

    const aprobado = await llamar(`/pagos/simulado/${idPreferencia(r.datos.urlPago)}`, { cuerpo: { aprobado: true } });
    assert.deepEqual(aprobado.datos, { ok: true, aprobado: true });
    const guardado = await prisma.pago.findUnique({ where: { pedidoId: r.datos.pedido.id } });
    assert.equal(guardado.estado, "APROBADO");
    assert.equal(String(guardado.comisionProcesador), "13.36"); // 330 × 3.49% × 1.16

    assert.equal((await llamar(`/restaurante/pedidos/${r.datos.pedido.id}/aceptar`, { rol: "RESTAURANTE", id: negocio.id, cuerpo: { minutos: 10 } })).status, 200);
    const repartidor = await prisma.repartidor.create({ data: { nombre: "Beto", telefono: "7470000009", disponibleHasta: new Date("2100-01-01"), ...leerIne("PRUEBA000000000002") } });
    const disponibles = await llamar("/repartidor/pedidos/disponibles", { rol: "REPARTIDOR", id: repartidor.id });
    assert.equal(disponibles.datos.pedidos[0].metodoPago, "TARJETA");
    assert.equal(disponibles.datos.pedidos[0].totalCobrarCentavos, 0);
  });

  test("pago rechazado: el pedido no avanza; el aviso repetido no cambia nada", async () => {
    const r = await pedirConTarjeta();
    const pref = idPreferencia(r.datos.urlPago);
    assert.deepEqual((await llamar(`/pagos/simulado/${pref}`, { cuerpo: { aprobado: false } })).datos, { ok: true, aprobado: false });
    assert.equal((await prisma.pedido.findUnique({ where: { id: r.datos.pedido.id } })).estado, "PAGO_PENDIENTE");
    assert.equal((await prisma.pago.findFirst()).estado, "RECHAZADO");
    assert.equal((await llamar("/pagos/simulado/no-existe", { cuerpo: { aprobado: true } })).status, 404);
  });

  test("después de un rechazo se puede pagar con otra tarjeta; el rechazo atrasado no deshace el pago", async () => {
    const r = await pedirConTarjeta();
    const pref = idPreferencia(r.datos.urlPago);
    const rechazado = simulado.simular(pref, false);
    await pagos.confirmarPago(rechazado);
    const idPago = simulado.simular(pref, true);
    assert.equal((await pagos.confirmarPago(idPago)).estado, "POR_CONFIRMAR");
    assert.equal(await pagos.confirmarPago(rechazado), null);
    const pago = await prisma.pago.findFirst();
    assert.deepEqual([pago.estado, pago.idPago], ["APROBADO", idPago]);
    assert.equal(simulado.reembolsado(idPago), false);
  });

  test("dos cobros del mismo pedido: solo se devuelve el segundo, y si falla se avisa con error para que se repita", async () => {
    const r = await pedirConTarjeta();
    const pref = idPreferencia(r.datos.urlPago);
    const primero = simulado.simular(pref, true);
    const segundo = simulado.simular(pref, true);
    await pagos.confirmarPago(primero);
    const original = simulado.reembolsar;
    simulado.reembolsar = async () => { throw new Error("Mercado Pago caído"); };
    try {
      await assert.rejects(pagos.confirmarPago(segundo), /caído/);
    } finally {
      simulado.reembolsar = original;
    }
    assert.equal(await pagos.confirmarPago(segundo), null);
    assert.equal(await pagos.confirmarPago(segundo), null);
    assert.deepEqual([simulado.reembolsado(primero), simulado.reembolsado(segundo)], [false, true]);
    assert.equal((await prisma.pago.findFirst()).idPago, primero);
    assert.equal((await prisma.pedido.findFirst()).estado, "POR_CONFIRMAR");
    assert.equal(await prisma.auditoria.count({ where: { accion: "COBRO DE MAS REEMBOLSADO" } }), 1);
  });

  test("el repartidor cancela un pedido pagado con tarjeta: se reembolsa", async () => {
    const r = await pedirConTarjeta();
    const idPago = simulado.simular(idPreferencia(r.datos.urlPago), true);
    await pagos.confirmarPago(idPago);
    const repartidor = await prisma.repartidor.create({ data: { nombre: "Beto", telefono: "7470000009", disponibleHasta: new Date("2100-01-01"), ...leerIne("PRUEBA000000000002") } });
    const pedidoId = r.datos.pedido.id;
    await prisma.pedido.update({ where: { id: pedidoId }, data: { estado: "ASIGNADO", repartidorId: repartidor.id } });
    const cambio = { idCambio: "c-1", pedidoId, de: "ASIGNADO", a: "CANCELADO", motivo: "El negocio cerró", horaTelefono: ahora.toISOString() };
    const s = await llamar("/repartidor/sincronizar", { rol: "REPARTIDOR", id: repartidor.id, cuerpo: { cambios: [cambio] } });
    assert.equal(s.datos.resultados?.[0].resultado, "APLICADO", s.texto);
    // El reembolso corre después de responder.
    let estado;
    for (let i = 0; i < 100 && estado !== "REEMBOLSADO"; i += 1) {
      await new Promise((listo) => setTimeout(listo, 20));
      estado = (await prisma.pago.findFirst()).estado;
    }
    assert.equal(estado, "REEMBOLSADO");
    assert.equal(simulado.reembolsado(idPago), true);
  });

  test("volver a abrir el pago: solo el dueño y solo mientras se espera", async () => {
    const r = await pedirConTarjeta();
    const ruta = `/cliente/cuenta/pedidos/${r.datos.pedido.id}/pago`;
    const abrir = (id) => llamar(ruta, { rol: "CLIENTE", id, metodo: "POST" });
    assert.equal((await abrir(ana.id)).datos.urlPago, r.datos.urlPago);
    const otro = await prisma.cliente.create({ data: { nombre: "Luis", telefono: "7471112244" } });
    assert.equal((await abrir(otro.id)).status, 404);
    await pagos.confirmarPago(simulado.simular(idPreferencia(r.datos.urlPago), true));
    assert.equal((await abrir(ana.id)).status, 409);
  });

  test("el mismo aviso dos veces solo aprueba una vez", async () => {
    const r = await pedirConTarjeta();
    const idPago = simulado.simular(idPreferencia(r.datos.urlPago), true);
    assert.ok(await pagos.confirmarPago(idPago));
    assert.equal(await pagos.confirmarPago(idPago), null);
    assert.equal(await prisma.auditoria.count({ where: { entidad: "Pago", accion: "APROBADO" } }), 1);
  });

  test("monto distinto: el pedido no avanza y el pago se reembolsa", async () => {
    const r = await pedirConTarjeta();
    const idPago = simulado.simular(idPreferencia(r.datos.urlPago), true);
    const original = simulado.consultarPago;
    simulado.consultarPago = async (id) => ({ ...(await original(id)), totalCentavos: 100 });
    try {
      assert.equal(await pagos.confirmarPago(idPago), null);
    } finally {
      simulado.consultarPago = original;
    }
    assert.equal((await prisma.pedido.findUnique({ where: { id: r.datos.pedido.id } })).estado, "PAGO_PENDIENTE");
    assert.equal((await prisma.pago.findFirst()).estado, "REEMBOLSADO");
    assert.match(errores[0], /no coincide/);
  });

  test("el negocio rechaza o el cliente cancela un pedido pagado: se reembolsa", async () => {
    const primero = await pedirConTarjeta("t-1");
    const pago1 = simulado.simular(idPreferencia(primero.datos.urlPago), true);
    await pagos.confirmarPago(pago1);
    await llamar(`/restaurante/pedidos/${primero.datos.pedido.id}/rechazar`, { rol: "RESTAURANTE", id: negocio.id, cuerpo: { motivo: "Cerramos" } });
    assert.equal(simulado.reembolsado(pago1), true);
    assert.equal((await prisma.pago.findUnique({ where: { pedidoId: primero.datos.pedido.id } })).estado, "REEMBOLSADO");

    const segundo = await pedirConTarjeta("t-2");
    const pago2 = simulado.simular(idPreferencia(segundo.datos.urlPago), true);
    await pagos.confirmarPago(pago2);
    await llamar(`/cliente/cuenta/pedidos/${segundo.datos.pedido.id}/cancelar`, { rol: "CLIENTE", id: ana.id, metodo: "POST" });
    assert.equal(simulado.reembolsado(pago2), true);
  });

  test("pago que llega después de cancelar por tiempo: se reembolsa y el pedido sigue cancelado", async () => {
    const r = await pedirConTarjeta();
    await prisma.pedido.update({ where: { id: r.datos.pedido.id }, data: { estado: "CANCELADO", motivoCancelacion: "No se completó el pago" } });
    const idPago = simulado.simular(idPreferencia(r.datos.urlPago), true);
    assert.equal(await pagos.confirmarPago(idPago), null);
    assert.equal(simulado.reembolsado(idPago), true);
    assert.equal((await prisma.pedido.findUnique({ where: { id: r.datos.pedido.id } })).estado, "CANCELADO");
  });

  test("si el reembolso falla, el pago queda APROBADO para que el administrador lo vea", async () => {
    const r = await pedirConTarjeta();
    const idPago = simulado.simular(idPreferencia(r.datos.urlPago), true);
    await pagos.confirmarPago(idPago);
    const original = simulado.reembolsar;
    simulado.reembolsar = async () => { throw new Error("Mercado Pago caído"); };
    try {
      const rechazo = await llamar(`/restaurante/pedidos/${r.datos.pedido.id}/rechazar`, { rol: "RESTAURANTE", id: negocio.id, cuerpo: { motivo: "Cerramos" } });
      assert.equal(rechazo.status, 200);
    } finally {
      simulado.reembolsar = original;
    }
    assert.equal((await prisma.pago.findFirst()).estado, "APROBADO");
    assert.match(errores.at(-1), /Mercado Pago caído/);
    const verAdmin = async () => (await llamar("/admin/pedidos?dia=2026-12-14", { rol: "ADMINISTRADOR" })).datos.pedidos[0];
    const visto = await verAdmin();
    assert.deepEqual([visto.metodoPago, visto.estadoPago, visto.reembolsoPendiente, visto.motivoRechazo], ["TARJETA", "APROBADO", true, "Cerramos"]);

    await pagos.reintentarReembolsos();
    assert.equal(simulado.reembolsado(idPago), true);
    assert.deepEqual([(await verAdmin()).estadoPago, (await verAdmin()).reembolsoPendiente], ["REEMBOLSADO", false]);
  });

  test("reintentar reembolsos: no toca pedidos vigentes, y reconoce lo devuelto desde el panel de Mercado Pago", async () => {
    const vigente = simulado.simular(idPreferencia((await pedirConTarjeta("t-1")).datos.urlPago), true);
    await pagos.confirmarPago(vigente);
    const otro = await pedirConTarjeta("t-2");
    const devuelto = simulado.simular(idPreferencia(otro.datos.urlPago), true);
    await pagos.confirmarPago(devuelto);
    await prisma.pedido.update({ where: { id: otro.datos.pedido.id }, data: { estado: "CANCELADO" } });
    await simulado.reembolsar(devuelto);
    const original = simulado.reembolsar;
    simulado.reembolsar = async () => { throw new Error("ya devuelto"); };
    try {
      await pagos.reintentarReembolsos();
    } finally {
      simulado.reembolsar = original;
    }
    assert.equal(simulado.reembolsado(vigente), false);
    assert.equal((await prisma.pago.findUnique({ where: { pedidoId: otro.datos.pedido.id } })).estado, "REEMBOLSADO");
  });

  test("webhook con firma inválida: 401 sin consultar el pago", async () => {
    const mp = crearPagos({ modo: "mercadopago", token: "t", secretoWebhook: "s", urlApi: "x", urlApp: "y" }, prisma, { consultar: () => assert.fail("no debe consultar") });
    const app = crearApp(prisma, { pagos: mp }).listen(0);
    await new Promise((r) => app.once("listening", r));
    try {
      const r = await fetch(`http://127.0.0.1:${app.address().port}/api/pagos/webhook?type=payment&data.id=123`, {
        method: "POST", headers: { "Content-Type": "application/json", "x-signature": "ts=1,v1=abc" }, body: "{}",
      });
      assert.equal(r.status, 401);
    } finally {
      await new Promise((r) => app.close(r));
    }
  });

  test("corte: el pedido con tarjeta entregado hace que Pedimo pague la comida menos la comisión", async () => {
    const r = await pedirConTarjeta();
    await pagos.confirmarPago(simulado.simular(idPreferencia(r.datos.urlPago), true));
    await prisma.pedido.update({ where: { id: r.datos.pedido.id }, data: { estado: "ENTREGADO" } });
    const corte = await llamar("/restaurante/corte?semana=2026-12-14", { rol: "RESTAURANTE", id: negocio.id });
    assert.equal(corte.status, 200, corte.texto);
    // Comida $300, comisión $30 → Pedimo paga $270.
    assert.equal(corte.datos.comidaTarjetaCentavos, 30000);
    assert.equal(corte.datos.aPagarCentavos, 0);
    assert.equal(corte.datos.pagoAlNegocioCentavos, 27000);
  });
});
