// Límite de deuda propio, pedidos cancelados que Pedimo cubre, reembolsos, saldo del cliente e impuestos del corte.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { crearRutas } = require("../../src/rutasMapa");
const { crearPagos } = require("../../src/pagos");
const { crearMercadoPago } = require("../../src/pagos/mercadoPago");
const { crearSimulado } = require("../../src/pagos/simulado");
const { leerTopeDeuda } = require("../../src/deudaRepartidor");
const { vencerPedidos } = require("../../src/vencimientos");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo } = require("../ayudantes/baseDatos");

const mx = (hora, dia = 14) => new Date(`2026-12-${dia}T${hora}:00-06:00`); // el 14 es lunes
const HORARIO = { 1: [["09:00", "20:00"]], 2: [["09:00", "20:00"]] };
const NEGOCIO = { latitud: "17.666000", longitud: "-99.380000" };
const CASA = { latitud: 17.6795, longitud: -99.38 }; // 1.95 km: envío de $30
const DEL_LUNES = new Date("2026-12-14T06:00:00Z");

test("Mercado Pago: dos devoluciones iguales del mismo pago llevan claves distintas", async () => {
  const claves = [];
  const consultar = async (url, opciones) => {
    claves.push([JSON.parse(opciones.body).amount, opciones.headers["X-Idempotency-Key"]]);
    return { ok: true, json: async () => ({}) };
  };
  const mp = crearMercadoPago({ token: "tok" }, { consultar });
  await mp.reembolsar("99", 2000, 2000);
  await mp.reembolsar("99", 2000, 4000);
  assert.deepEqual(claves, [[20, "reembolso-99-2000"], [20, "reembolso-99-4000"]]);
});

describe("dinero en pedimo_test", () => {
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
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: true, abierto: true, horario: HORARIO, ...NEGOCIO } });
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
  /** Cambia las reglas vigentes sin pasar por el historial. */
  const ponerReglas = (data) => prisma.parametros.updateMany({ where: { vigenteHasta: null }, data });

  const solicitar = (extra) => comoAna("POST", "/pedidos", { ...carrito, idRegistro: `d-${++numero}`, metodoPago: "EFECTIVO", ...extra });
  const pagar = async (id) => pagos.confirmarPago(simulado.simular((await leerPago(id)).idPreferencia, true));
  /** $300 + $30 + $5 = $335, aceptado. */
  async function pedir(extra = {}) {
    const r = await solicitar(extra);
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    const { id, metodoPago } = r.datos.pedido;
    if (metodoPago === "TARJETA") await pagar(id);
    assert.equal((await negocio("POST", `/pedidos/${id}/aceptar`, { minutos: 20 })).status, 200);
    return id;
  }
  const leerPago = (pedidoId) => prisma.pago.findUnique({ where: { pedidoId } });
  const ver = async (id) => (await comoAna("GET", `/pedidos/${id}`)).datos.pedido;
  const devuelto = async (id) => (await simulado.consultarPago((await leerPago(id)).idPago)).devueltoCentavos;
  async function entregar(id) {
    assert.equal((await reparto("POST", `/pedidos/${id}/tomar`)).status, 200);
    const { claveEntrega } = await prisma.pedido.findUnique({ where: { id } });
    for (const [a, extra] of [["RECOGIDO", {}], ["ENTREGADO", { claveEntrega }]]) {
      const r = await reparto("POST", "/sincronizar", { cambios: [{ idCambio: `c-${++numero}`, pedidoId: id, a, horaTelefono: reloj.toISOString(), ...extra }] });
      assert.equal(r.datos.resultados[0].resultado, "APLICADO", JSON.stringify(r.datos));
    }
  }
  const entregado = async (extra) => {
    const id = await pedir(extra);
    await entregar(id);
    return id;
  };
  async function reportar(pedidoId) {
    const r = await comoAna("POST", "/soporte", { categoria: "COBRO", descripcion: "Faltó un producto", idRegistro: `r-${++numero}`, pedidoId });
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    return r.datos.reporte.id;
  }
  const resolver = (id, montoCentavos, responsable) =>
    admin("POST", `/soporte/${id}/resolver`, { respuesta: "Te lo devolvemos", ...(responsable ? { reembolso: { montoCentavos, responsable } } : {}) });
  async function reembolsar(pedidoId, montoCentavos, responsable = "PEDIMO") {
    const r = await resolver(await reportar(pedidoId), montoCentavos, responsable);
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    return r.datos.reporte.reembolso;
  }
  /** Le deja a Ana un saldo sin pasar por un pedido suyo de esta prueba. */
  async function darSaldo(centavos) {
    const id = await entregado();
    await reembolsar(id, centavos);
    assert.equal(await saldo(), centavos);
    return id;
  }
  const saldo = async () => (await comoAna("GET", "/perfil")).datos.perfil.saldoCentavos;
  const corte = async (semana = "2026-12-14") => (await negocio("GET", `/corte?semana=${semana}`)).datos;
  const cuenta = async () => (await reparto("GET", "/cuenta")).datos;
  const reporte = async () => (await admin("GET", "/reportes?desde=2026-12-14&hasta=2026-12-20")).datos;

  describe("límite de deuda propio", () => {
    const ponerTope = (topeDeudaCentavos) => admin("PATCH", `/repartidores/${repartidor.id}`, { topeDeudaCentavos });

    test("vacío usa el general; mayor, menor o 0 mandan sobre él", async () => {
      const general = await leerTopeDeuda(prisma, repartidor.id, reloj);
      assert.equal(general, 30000);
      for (const [tope, esperado] of [[50000, 50000], [1000, 1000], [0, 0], [null, general]]) {
        const r = await ponerTope(tope);
        assert.deepEqual([r.status, r.datos.repartidor.topeDeudaCentavos], [200, tope], JSON.stringify(r.datos));
        assert.equal((await cuenta()).limite.topeCentavos, esperado);
      }
      for (const malo of [-1, 10.5, "500", 1_000_001]) assert.equal((await ponerTope(malo)).status, 400, String(malo));
      assert.equal(await prisma.auditoria.count({ where: { entidad: "Repartidor" } }), 4);
    });

    test("con su límite más bajo ya no toma pedidos en efectivo, y con 0 sí", async () => {
      await entregado(); // debe $8
      await ponerTope(800);
      const id = await pedir();
      assert.equal((await reparto("POST", `/pedidos/${id}/tomar`)).status, 409);
      await ponerTope(0);
      assert.equal((await reparto("POST", `/pedidos/${id}/tomar`)).status, 200);
    });
  });

  describe("pedidos cancelados que Pedimo cubre", () => {
    const vencer = async () => {
      reloj = mx("10:25");
      await vencerPedidos(prisma, reloj, { pagos });
    };

    test("en 0 no se abona nada", async () => {
      const id = await pedir();
      await vencer();
      assert.equal((await ver(id)).estado, "CANCELADO");
      const c = await corte();
      assert.deepEqual([c.compensacionesCentavos, c.pagoAlNegocioCentavos, c.cancelados.pedidos], [0, 0, 1]);
    });

    test("al 35%, en efectivo y con tarjeta, entra al corte sin contar como venta", async () => {
      await ponerReglas({ compensacionPorcentaje: 35 });
      const ids = [await pedir(), await pedir({ metodoPago: "TARJETA" })];
      await vencer();
      assert.equal((await leerPago(ids[1])).estado, "REEMBOLSADO", "al cliente se le devuelve todo");
      const c = await corte();
      assert.deepEqual(
        [c.entregados.pedidos, c.cancelados.pedidos, c.comisionCentavos, c.compensacionesCentavos, c.pagoAlNegocioCentavos],
        [0, 2, 0, 21000, 21000]
      );
      assert.equal((await negocio("GET", `/pedidos/${ids[0]}`)).datos.pedido.compensacionCentavos, 10500);
      const r = await reporte();
      assert.deepEqual([r.ventasCentavos, r.compensacionesCentavos, r.utilidadCentavos], [0, 21000, -21000]);

      reloj = mx("10:00", 21);
      const generado = await admin("POST", "/cortes", { restauranteId: restaurante.id, semana: "2026-12-14" });
      assert.equal(generado.status, 201, JSON.stringify(generado.datos));
      const guardado = await corte();
      assert.deepEqual([guardado.estimado, guardado.estado, guardado.compensacionesCentavos, guardado.pagoAlNegocioCentavos], [false, "PENDIENTE", 21000, 21000]);
      assert.equal((await corte("2026-12-21")).compensacionesCentavos, 0, "no se paga dos veces");
    });

    test("si lo cancela el negocio no se le cubre", async () => {
      await ponerReglas({ compensacionPorcentaje: 35 });
      const id = await pedir();
      const r = await negocio("POST", `/pedidos/${id}/cancelar`, { motivo: "Se acabó el gas" });
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      assert.equal((await corte()).compensacionesCentavos, 0);
    });
  });

  describe("reembolsos", () => {
    test("en efectivo va al saldo, y lo paga quien se eligió", async () => {
      const id = await entregado();
      const antes = { pago: (await corte()).aPagarCentavos, debe: (await cuenta()).pendienteCentavos, utilidad: (await reporte()).utilidadCentavos };
      assert.deepEqual([antes.pago, antes.debe, antes.utilidad], [3000, 800, 3800]);

      assert.deepEqual(await reembolsar(id, 5000, "NEGOCIO"), { montoCentavos: 5000, aTarjetaCentavos: 0, aSaldoCentavos: 5000, hecho: true, responsable: "NEGOCIO" });
      const c = await corte();
      assert.deepEqual([c.cargosCentavos, c.aPagarCentavos, c.cargos], [5000, 8000, [{ pedidoId: id, montoCentavos: 5000 }]]);

      await reembolsar(id, 2000, "REPARTIDOR");
      const suya = await cuenta();
      assert.deepEqual([suya.pendienteCentavos, suya.reembolsos], [2800, [{ pedidoId: id, dia: "2026-12-14", montoCentavos: 2000 }]]);
      assert.equal((await reporte()).utilidadCentavos, 3800, "Pedimo los recupera");

      await reembolsar(id, 1000, "PEDIMO");
      const r = await reporte();
      assert.deepEqual([r.reembolsosCentavos, r.utilidadCentavos], [1000, 2800]);
      assert.equal(await saldo(), 8000);
      const { reportes } = (await comoAna("GET", "/soporte")).datos;
      assert.equal(reportes[0].reembolso.responsable, undefined, "el cliente no ve quién lo pagó");
    });

    test("con tarjeta regresa a la tarjeta; dos iguales del mismo pago no se confunden", async () => {
      const id = await entregado({ metodoPago: "TARJETA" });
      for (const total of [2000, 4000]) {
        const r = await reembolsar(id, 2000);
        assert.deepEqual([r.aTarjetaCentavos, r.aSaldoCentavos, r.hecho], [2000, 0, true]);
        assert.deepEqual([await devuelto(id), (await leerPago(id)).montoDevuelto.toFixed(2)], [total, `${total / 100}.00`]);
      }
      assert.equal(await saldo(), 0);
    });

    test("dos reportes a la vez del mismo pedido: se devuelve la suma", async () => {
      const id = await entregado({ metodoPago: "TARJETA" });
      const ids = [await reportar(id), await reportar(id)];
      const juntos = await Promise.all(ids.map((r) => resolver(r, 2000, "PEDIMO")));
      assert.deepEqual(juntos.map((r) => r.status), [200, 200]);
      assert.equal(await devuelto(id), 4000);
    });

    test("doble toque: un solo reembolso", async () => {
      const reporteId = await reportar(await entregado());
      const juntos = await Promise.all([resolver(reporteId, 5000, "PEDIMO"), resolver(reporteId, 5000, "PEDIMO")]);
      assert.deepEqual(juntos.map((r) => r.status).sort(), [200, 409]);
      assert.equal(await saldo(), 5000);
    });

    test("nunca más de lo que pagó, ni si no pagó", async () => {
      const id = await entregado();
      const reporteId = await reportar(id);
      const { reportes } = (await admin("GET", "/soporte?estado=ABIERTO")).datos;
      assert.deepEqual(reportes[0].maximosReembolso, { NEGOCIO: 33000, REPARTIDOR: 33000, PEDIMO: 33500 });
      assert.equal((await resolver(reporteId, 33001, "NEGOCIO")).status, 400);
      assert.equal((await resolver(reporteId, 33501, "PEDIMO")).status, 400);
      for (const malo of [0, -1, 10.5, "50"]) assert.equal((await resolver(reporteId, malo, "PEDIMO")).status, 400, String(malo));
      assert.equal((await resolver(reporteId, 100, "CLIENTE")).status, 400);
      assert.equal((await prisma.reporteSoporte.findUnique({ where: { id: reporteId } })).estado, "ABIERTO", "un error no lo cierra");
      await resolver(reporteId, 33000, "NEGOCIO");
      assert.equal((await resolver(await reportar(id), 501, "PEDIMO")).status, 400);

      const enCurso = await pedir();
      assert.equal((await resolver(await reportar(enCurso), 100, "PEDIMO")).status, 409);
      assert.equal(await saldo(), 33000);
    });

    test("si el procesador falla queda en proceso y se reintenta sin repetirse", async () => {
      const id = await entregado({ metodoPago: "TARJETA" });
      const original = simulado.reembolsar;
      try {
        simulado.reembolsar = async () => { throw new Error("sin red"); };
        assert.equal((await reembolsar(id, 2000)).hecho, false);
        // Sí lo devolvió, pero la respuesta no llegó.
        simulado.reembolsar = async (...datos) => { await original(...datos); throw new Error("se cortó"); };
        await pagos.reintentarReembolsos();
      } finally {
        simulado.reembolsar = original;
      }
      await pagos.reintentarReembolsos();
      await pagos.reintentarReembolsos();
      assert.equal(await devuelto(id), 2000);
      assert.equal((await comoAna("GET", "/soporte")).datos.reportes[0].reembolso.hecho, true);
    });

    test("el corte lo cobra una sola vez, y uno posterior toca al siguiente", async () => {
      const id = await entregado();
      await reembolsar(id, 5000, "NEGOCIO");
      reloj = mx("10:00", 21);
      assert.equal((await admin("POST", "/cortes", { restauranteId: restaurante.id, semana: "2026-12-14" })).status, 201);
      const pedido = await negocio("POST", "/descargas", { tipo: "CORTE", semana: "2026-12-14" });
      const pdf = await fetch(new URL(pedido.datos.ruta, base));
      assert.equal(pdf.status, 200);
      await reembolsar(id, 1000, "NEGOCIO");
      assert.deepEqual([(await corte()).cargosCentavos, (await corte("2026-12-21")).cargosCentavos], [5000, 1000]);
    });
  });

  describe("saldo del cliente", () => {
    test("en efectivo: paga menos, Pedimo se lo abona al repartidor y el negocio cobra igual", async () => {
      await darSaldo(5000);
      const debia = (await cuenta()).pendienteCentavos;
      const { cotizacion } = (await comoAna("POST", "/cotizar", carrito)).datos;
      assert.deepEqual([cotizacion.saldoCentavos, cotizacion.minimoTarjetaCentavos], [5000, 1000]);
      const id = await pedir({ usarSaldo: true, totalCentavos: 28500 });
      const p = await ver(id);
      assert.deepEqual([p.totalCentavos, p.saldoUsadoCentavos, p.porPagarCentavos, await saldo()], [33500, 5000, 28500, 0]);
      await entregar(id);
      assert.equal((await cuenta()).pendienteCentavos, debia + 800 - 5000);
      const cierre = (await reparto("GET", "/cierre?dia=2026-12-14")).datos;
      assert.equal(cierre.saldos.centavos, 5000);
      assert.equal((await corte()).aPagarCentavos, 6000);
    });

    test("cubre todo en efectivo; con tarjeta siempre quedan $10", async () => {
      await darSaldo(33500);
      const tarjeta = await solicitar({ metodoPago: "TARJETA", usarSaldo: true });
      assert.deepEqual([tarjeta.datos.pedido.saldoUsadoCentavos, (await leerPago(tarjeta.datos.pedido.id)).monto.toFixed(2)], [32500, "10.00"]);
      assert.equal((await comoAna("POST", `/pedidos/${tarjeta.datos.pedido.id}/cancelar`, {})).status, 200);
      assert.equal(await saldo(), 33500, "sin cobro, el saldo regresa");
      const id = await pedir({ usarSaldo: true });
      assert.deepEqual([(await ver(id)).porPagarCentavos, await saldo()], [0, 0]);
      await entregar(id);
    });

    test("no se usa si no lo pide, y si el total cambió se le avisa", async () => {
      await darSaldo(5000);
      const r = await solicitar({ usarSaldo: true, totalCentavos: 33500 });
      assert.equal(r.status, 409);
      assert.match(r.datos.error, /\$285\.00/);
      assert.equal((await solicitar({ usarSaldo: "sí" })).status, 400);
      assert.equal((await ver(await pedir({ totalCentavos: 33500 }))).saldoUsadoCentavos, 0);
      assert.equal(await saldo(), 5000);
    });

    test("cancelado con cargo: la devolución va primero a la tarjeta y lo demás al saldo", async () => {
      await darSaldo(30000);
      const id = await pedir({ metodoPago: "TARJETA", usarSaldo: true }); // $35 en tarjeta
      const r = await comoAna("POST", `/pedidos/${id}/cancelar`, { cargoCentavos: 15500 });
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      assert.deepEqual(r.datos.pedido.cargo, { cargoCentavos: 15500, devolucionCentavos: 18000, aSaldoCentavos: 14500 });
      assert.deepEqual([await devuelto(id), await saldo()], [3500, 14500]);
    });

    test("un reembolso de un pedido pagado con los dos: hasta lo cobrado va a la tarjeta", async () => {
      await darSaldo(30000);
      const id = await entregado({ metodoPago: "TARJETA", usarSaldo: true });
      const r = await reembolsar(id, 10000);
      assert.deepEqual([r.aTarjetaCentavos, r.aSaldoCentavos, await devuelto(id), await saldo()], [3500, 6500, 3500, 6500]);
    });

    test("dos pedidos a la vez no gastan el mismo saldo", async () => {
      await darSaldo(5000);
      const juntos = await Promise.all([1, 2].map(() => solicitar({ metodoPago: "TARJETA", usarSaldo: true, totalCentavos: 28500 })));
      assert.deepEqual(juntos.map((r) => r.status).sort(), [201, 409], JSON.stringify(juntos));
      assert.equal(await saldo(), 0);
    });
  });

  describe("impuestos del corte", () => {
    // Tasas de ejemplo, para probar la cuenta. Las reales las confirma el contador.
    const ENCENDIDOS = { cobrarIvaComision: true, retencionIsrConRfc: "2.5", retencionIvaConRfc: "8", retencionIsrSinRfc: "20", retencionIvaSinRfc: "16" };
    const desdeElLunes = (data) => ponerReglas({ ...data, vigenteDesde: DEL_LUNES });

    test("apagados no cambian nada", async () => {
      await entregado();
      const c = await corte();
      assert.deepEqual([c.ivaCentavos, c.retencionIsrCentavos, c.retencionIvaCentavos, c.aPagarCentavos], [0, 0, 0, 3000]);
    });

    test("el IVA se suma al 10%, y la retención es solo de la venta con tarjeta", async () => {
      await desdeElLunes(ENCENDIDOS);
      await entregado();
      const efectivo = await corte();
      assert.deepEqual([efectivo.ivaCentavos, efectivo.retencionIsrCentavos, efectivo.aPagarCentavos], [480, 0, 3480]);
      await entregado({ metodoPago: "TARJETA" });
      const c = await corte(); // sin RFC, sobre $258.62
      assert.deepEqual([c.comisionCentavos, c.ivaCentavos, c.retencionIsrCentavos, c.retencionIvaCentavos], [6000, 960, 5172, 4138]);
      assert.equal(c.pagoAlNegocioCentavos, 30000 - 6000 - 960 - 5172 - 4138);

      reloj = mx("10:00", 21);
      assert.equal((await admin("POST", "/cortes", { restauranteId: restaurante.id, semana: "2026-12-14" })).status, 201);
      const r = await reporte();
      assert.deepEqual([r.ivaCobradoCentavos, r.retencionIsrCentavos, r.retencionIvaCentavos], [960, 5172, 4138]);
      await ponerReglas({ cobrarIvaComision: false });
      assert.equal((await corte()).ivaCentavos, 960, "el corte hecho no cambia");
    });

    test("cambiados a media semana aplican desde el lunes siguiente", async () => {
      await desdeElLunes({});
      reloj = mx("12:00", 15);
      const r = await admin("PATCH", "/parametros", { cobrarIvaComision: true });
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      await entregado();
      assert.equal((await corte()).ivaCentavos, 0);
      reloj = mx("12:00", 21);
      await entregado();
      assert.equal((await corte("2026-12-21")).ivaCentavos, 480);
    });

    test("las reglas se validan", async () => {
      const cambiar = async (datos) => (await admin("PATCH", "/parametros", datos)).status;
      for (const malo of [{ compensacionPorcentaje: 101 }, { compensacionPorcentaje: 1.5 }, { cobrarIvaComision: "sí" }, { ivaPorcentaje: "-1" }, { ivaPorcentaje: "16.005" }, { retencionIsrSinRfc: "60", retencionIvaSinRfc: "41" }]) {
        assert.equal(await cambiar(malo), 400, JSON.stringify(malo));
      }
      const r = await admin("PATCH", "/parametros", { compensacionPorcentaje: 35, retencionIsrConRfc: "2.5" });
      assert.deepEqual([r.datos.parametros.compensacionPorcentaje, r.datos.parametros.retencionIsrConRfc, r.datos.parametros.ivaPorcentaje], [35, "2.50", "16.00"]);
    });
  });
});
