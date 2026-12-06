const { test, describe, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { crearApp } = require("../../src/app");
const { aplicarCambio } = require("../../src/sincronizacion");
const {
  crearClientePrueba,
  verificarBase,
  verificarParalelismo,
  limpiarTablas,
  crearPedidoEjemplo,
  crearPedido,
  CLAVE_PRUEBA,
} = require("../ayudantes/baseDatos");

const TOKEN = crypto.randomBytes(32).toString("hex");
const VARIABLES = ["NODE_ENV", "PEDIMO_ID_POR_ENCABEZADO", "PEDIMO_ADMIN_TOKEN"];
const [S1, S2, S3, S4] = ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23"]; // lunes
/** Mediodía en México de un día. */
const mediodia = (dia) => new Date(`${dia}T18:00:00Z`);

describe("cortes y reclamos en /api/admin, en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let entornoOriginal;
  let ahora;
  let a; // id del restaurante
  let repartidorId;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await verificarParalelismo(prisma);
    servidor = crearApp(prisma, { ahora: () => ahora }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });

  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });

  beforeEach(async () => {
    entornoOriginal = VARIABLES.map((v) => [v, process.env[v]]);
    process.env.NODE_ENV = "test";
    process.env.PEDIMO_ID_POR_ENCABEZADO = "true";
    process.env.PEDIMO_ADMIN_TOKEN = TOKEN;
    await limpiarTablas(prisma);
    const ejemplo = await crearPedidoEjemplo(prisma); // queda PENDIENTE el 2026-11-25
    a = ejemplo.restaurante.id;
    repartidorId = ejemplo.repartidor.id;
    ahora = mediodia("2026-11-30"); // las semanas S1 a S4 ya terminaron
  });
  afterEach(() => {
    for (const [clave, valor] of entornoOriginal) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
  });

  async function llamar(metodo, ruta, cuerpo, encabezados) {
    const r = await fetch(`${base}${ruta}`, {
      method: metodo,
      headers: { ...encabezados, ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, texto, datos: JSON.parse(texto) };
  }
  const admin = (metodo, ruta, cuerpo) => llamar(metodo, `/admin${ruta}`, cuerpo, { "X-Admin-Token": TOKEN });
  const generar = (semana, restauranteId = a) => admin("POST", "/cortes", { restauranteId, semana });
  const verComoRestaurante = async (semana, id = a) =>
    (await llamar("GET", `/restaurante/corte?semana=${semana}`, undefined, { "X-Restaurante-Id": String(id) })).datos;

  /** Pedido de $300 a 2 km: comisión $30 y total $330. */
  const entregado = (dia, restauranteId = a) => crearPedido(prisma, { restauranteId, repartidorId, estado: "ENTREGADO", dia });
  const reclamar = (pedidoId, montoDescontarCentavos, otros = {}) =>
    admin("POST", "/reclamos", { pedidoId, motivo: "Comida incorrecta", evidencia: "Foto", montoDescontarCentavos, ...otros });
  /** Reclamo aprobado por la API, creado al mediodía del día indicado. */
  async function reclamoAprobado(pedidoId, centavos, dia) {
    const reloj = ahora;
    ahora = mediodia(dia);
    const { datos } = await reclamar(pedidoId, centavos);
    const r = await admin("POST", `/reclamos/${datos.reclamo.id}/aprobar`);
    ahora = reloj;
    assert.equal(r.status, 200);
    return datos.reclamo.id;
  }
  const montos = (c) => [c.comisionCentavos, c.descuentosCentavos, c.saldoAnteriorCentavos, c.aPagarCentavos, c.saldoAFavorCentavos];
  const corteDe = async (modelo, id) => (await prisma[modelo].findUnique({ where: { id } })).corteId;

  test("401 sin token en cortes y reclamos", async () => {
    for (const ruta of ["/admin/cortes?semana=2026-11-02", "/admin/reclamos"]) {
      assert.equal((await llamar("GET", ruta, undefined, {})).status, 401);
    }
    assert.equal((await llamar("POST", "/admin/cortes", { restauranteId: a, semana: S1 }, {})).status, 401);
  });

  // --- Generar ---

  test("genera el corte con solo los ENTREGADO de la semana y del restaurante", async () => {
    const otro = await prisma.restaurante.create({ data: { nombre: "Otra", direccion: "X", contacto: "Y" } });
    const propios = [await entregado(S1), await entregado("2026-11-08")];
    const ajeno = await entregado(S1, otro.id);
    const siguiente = await entregado(S2);
    const cancelado = await crearPedido(prisma, { restauranteId: a, repartidorId, estado: "CANCELADO", dia: S1 });

    const r = await generar(S1);
    assert.equal(r.status, 201);
    const { corte } = r.datos;
    assert.deepEqual(montos(corte), [6000, 0, 0, 6000, 0]);
    assert.equal(corte.estado, "PENDIENTE");
    assert.deepEqual([corte.periodoInicio, corte.periodoFin, corte.plazoPago], [S1, "2026-11-08", "2026-11-10"]);
    assert.deepEqual(corte.entregados, { pedidos: 2, montoComidaCentavos: 60000, comisionCentavos: 6000 });
    for (const p of propios) assert.equal(await corteDe("pedido", p.id), corte.id);
    for (const p of [ajeno, siguiente, cancelado]) assert.equal(await corteDe("pedido", p.id), null);

    const auditoria = await prisma.auditoria.findMany({ where: { entidad: "Corte" } });
    assert.equal(auditoria.length, 1);
    assert.deepEqual(auditoria[0].valorNuevo.pedidos, propios.map((p) => p.id));
    assert.ok(!JSON.stringify(auditoria).includes(CLAVE_PRUEBA));
  });

  test("generar dos veces el mismo corte, seguidas o a la vez, no duplica ni cambia montos", async () => {
    await entregado(S1);
    const dobles = await Promise.all([generar(S1), generar(S1)]);
    assert.deepEqual(dobles.map((r) => r.status).sort(), [200, 201]);
    assert.deepEqual(dobles[0].datos.corte, dobles[1].datos.corte);

    const tardio = await entregado(S1); // llega después del corte
    const tercera = await generar(S1);
    assert.equal(tercera.status, 200);
    assert.equal(tercera.datos.repetido, true);
    assert.deepEqual(tercera.datos.corte, dobles[0].datos.corte);
    assert.equal(await corteDe("pedido", tardio.id), null);
    assert.equal(await prisma.corte.count(), 1);
    assert.equal(await prisma.auditoria.count({ where: { entidad: "Corte" } }), 1);
  });

  test("una entrega tardía pasa al corte siguiente y se cobra una sola vez", async () => {
    await entregado(S1);
    const enCamino = await crearPedido(prisma, { restauranteId: a, repartidorId, estado: "RECOGIDO", dia: "2026-11-08" });
    await entregado(S2);
    assert.equal((await generar(S1)).datos.corte.comisionCentavos, 3000);

    const cambio = {
      idCambio: "tardio", pedidoId: enCamino.id, repartidorId, estadoNuevo: "ENTREGADO",
      claveEntrega: CLAVE_PRUEBA, creadoEnCliente: "2026-11-09T07:00:00Z",
    };
    assert.equal((await prisma.$transaction((tx) => aplicarCambio(tx, cambio))).resultado, "APLICADO");

    // El restaurante ve el mismo reparto que hará el corte.
    assert.equal((await verComoRestaurante(S1)).entregados.pedidos, 1);
    assert.equal((await verComoRestaurante(S2)).entregados.pedidos, 2);

    const segundo = await generar(S2);
    assert.equal(segundo.status, 201);
    assert.equal(segundo.datos.corte.comisionCentavos, 6000);
    assert.equal(await corteDe("pedido", enCamino.id), segundo.datos.corte.id);
    assert.equal((await generar(S3)).status, 409); // ya no queda nada por cobrar
  });

  test("cortes en orden: 409 con la semana pendiente; una semana sin movimientos no estorba", async () => {
    await entregado(S1);
    await entregado(S3);
    const r = await generar(S3);
    assert.equal(r.status, 409);
    assert.equal(r.datos.semana, S1);
    assert.match(r.datos.error, /2 de noviembre de 2026/);
    assert.equal(await prisma.corte.count(), 0);

    assert.equal((await generar(S1)).status, 201);
    assert.equal((await generar(S2)).status, 409); // sin movimientos: no se crea
    assert.equal((await generar(S3)).status, 201);
    // Algo tardío de S2 ya no abre un corte anterior al último: va al siguiente.
    const tardio = await entregado(S2);
    assert.equal((await generar(S2)).status, 409);
    const s4 = await generar(S4);
    assert.equal(s4.status, 201);
    assert.equal(await corteDe("pedido", tardio.id), s4.datos.corte.id);
  });

  test("un reclamo aprobado sin cortar también obliga a seguir el orden", async () => {
    const pedido = await entregado(S1);
    await generar(S1);
    await reclamoAprobado(pedido.id, 500, S2);
    await entregado(S3);
    const r = await generar(S3);
    assert.equal(r.status, 409);
    assert.equal(r.datos.semana, S2);
  });

  test("el corte se genera desde el lunes a las 00:00 de México", async () => {
    await entregado(S1);
    ahora = new Date("2026-11-09T05:59:59Z"); // domingo 11:59:59 pm
    assert.equal((await generar(S1)).status, 409);
    ahora = new Date("2026-11-09T06:00:00Z"); // lunes 12:00 am
    assert.equal((await generar(S1)).status, 201);
  });

  test("generar: 400 con datos inválidos y 404 si el restaurante no existe", async () => {
    for (const cuerpo of [undefined, {}, { restauranteId: a }, { restauranteId: a, semana: "2026-11-03" }, { restauranteId: String(a), semana: S1 }]) {
      assert.equal((await admin("POST", "/cortes", cuerpo)).status, 400);
    }
    assert.equal((await generar(S1, 999)).status, 404);
    assert.equal((await admin("GET", "/cortes")).status, 400);
  });

  // --- Saldo a favor ---

  test("el saldo a favor se traslada entre semanas hasta agotarse y el corte en $0 queda PAGADO", async () => {
    const p1 = await entregado(S1);
    await entregado(S2);
    await entregado(S4);
    await reclamoAprobado(p1.id, 8000, S1); // $80 contra $30 de comisión

    const c1 = (await generar(S1)).datos.corte;
    assert.deepEqual(montos(c1), [3000, 8000, 0, 0, 5000]);
    assert.deepEqual([c1.estado, c1.fechaPago], ["PAGADO", null]);

    assert.deepEqual(montos(await verComoRestaurante(S2)), [3000, 0, 5000, 0, 2000]); // estimado
    const c2 = (await generar(S2)).datos.corte;
    assert.deepEqual(montos(c2), [3000, 0, 5000, 0, 2000]);
    assert.equal(c2.estado, "PAGADO");

    // S3 no tuvo movimientos: el saldo espera.
    const c4 = (await generar(S4)).datos.corte;
    assert.deepEqual(montos(c4), [3000, 0, 2000, 1000, 0]);
    assert.equal(c4.estado, "PENDIENTE");
    assert.deepEqual(montos(await verComoRestaurante(S4)), montos(c4)); // guardado
    assert.deepEqual(montos(await verComoRestaurante("2026-11-30")), [0, 0, 0, 0, 0]); // ya no queda saldo

    // Total: $90 de comisión - $80 de reclamo = $10.
    assert.equal(c1.aPagarCentavos + c2.aPagarCentavos + c4.aPagarCentavos, 9000 - 8000);
  });

  test("el saldo de un restaurante no pasa a otro; descuento igual a la comisión da $0 sin saldo", async () => {
    const otro = await prisma.restaurante.create({ data: { nombre: "Otra", direccion: "X", contacto: "Y" } });
    const p = await entregado(S1);
    const q = await entregado(S1, otro.id);
    await reclamoAprobado(p.id, 5000, S1);
    await reclamoAprobado(q.id, 3000, S1);
    await entregado(S2, otro.id);
    await generar(S1);
    const c = (await generar(S1, otro.id)).datos.corte;
    assert.deepEqual([...montos(c), c.estado], [3000, 3000, 0, 0, 0, "PAGADO"]);
    assert.deepEqual(montos((await generar(S2, otro.id)).datos.corte), [3000, 0, 0, 3000, 0]);
  });

  // --- Reclamos ---

  test("un reclamo aprobado se descuenta una sola vez", async () => {
    const p1 = await entregado(S1);
    await entregado(S2);
    const id = await reclamoAprobado(p1.id, 1050, S1);
    const c1 = (await generar(S1)).datos.corte;
    assert.deepEqual(montos(c1), [3000, 1050, 0, 1950, 0]);

    const otraVez = await admin("POST", `/reclamos/${id}/aprobar`); // ya descontado
    assert.equal(otraVez.datos.repetido, true);
    assert.equal(otraVez.datos.reclamo.semanaCorte, S1);
    assert.deepEqual(montos((await generar(S2)).datos.corte), [3000, 0, 0, 3000, 0]);
    assert.equal(await corteDe("reclamo", id), c1.id);
  });

  test("un reclamo creado en una semana y aprobado después de su corte se descuenta en el siguiente", async () => {
    const p1 = await entregado(S1);
    await entregado(S2);
    ahora = mediodia(S1);
    const { id } = (await reclamar(p1.id, 1000)).datos.reclamo;
    ahora = mediodia("2026-11-30");
    assert.equal((await generar(S1)).datos.corte.descuentosCentavos, 0); // abierto: no descuenta
    await admin("POST", `/reclamos/${id}/aprobar`);
    assert.equal((await generar(S2)).datos.corte.descuentosCentavos, 1000);
  });

  test("dos aprobaciones simultáneas: una aplica, la otra es repetida y hay un solo registro", async () => {
    const p = await entregado(S1);
    ahora = mediodia(S1);
    const { id } = (await reclamar(p.id, 1000)).datos.reclamo;
    ahora = mediodia("2026-11-30");
    const r = await Promise.all([1, 2].map(() => admin("POST", `/reclamos/${id}/aprobar`)));
    assert.deepEqual(r.map((x) => x.status), [200, 200]);
    assert.deepEqual(r.map((x) => x.datos.repetido).sort(), [false, true]);
    assert.equal(await prisma.auditoria.count({ where: { entidad: "Reclamo", accion: "APROBADO" } }), 1);
    assert.equal((await generar(S1)).datos.corte.descuentosCentavos, 1000);
  });

  test("aprobar y rechazar a la vez: solo una decisión queda", async () => {
    const { id } = (await reclamar((await entregado(S1)).id, 1000)).datos.reclamo;
    const r = await Promise.all([
      admin("POST", `/reclamos/${id}/aprobar`),
      admin("POST", `/reclamos/${id}/rechazar`, { motivo: "Sin evidencia" }),
    ]);
    assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]);
    assert.equal(await prisma.auditoria.count({ where: { entidad: "Reclamo", accion: { not: "ALTA" } } }), 1);
  });

  test("aprobar mientras se genera el corte espera: el reclamo queda en ese corte o en el siguiente, completo", async () => {
    const p = await entregado(S1);
    await entregado(S2);
    ahora = mediodia(S1);
    const { id } = (await reclamar(p.id, 1000)).datos.reclamo;
    ahora = mediodia("2026-11-30");
    const [c1, aprobado] = await Promise.all([generar(S1), admin("POST", `/reclamos/${id}/aprobar`)]);
    assert.deepEqual([c1.status, aprobado.status], [201, 200]);
    const c2 = await generar(S2);
    const descuentos = [c1, c2].map((c) => c.datos.corte.descuentosCentavos);
    assert.deepEqual([...descuentos].sort((x, y) => x - y), [0, 1000]);
    assert.equal(await corteDe("reclamo", id), [c1, c2][descuentos.indexOf(1000)].datos.corte.id);
  });

  test("rechazar pide motivo, no descuenta y permite registrar otro reclamo", async () => {
    const p = await entregado(S1);
    const { id } = (await reclamar(p.id, 1000)).datos.reclamo;
    assert.equal((await admin("POST", `/reclamos/${id}/rechazar`, {})).status, 400);
    assert.equal((await admin("POST", `/reclamos/${id}/rechazar`, { motivo: "Sin evidencia" })).datos.repetido, false);
    assert.equal((await admin("POST", `/reclamos/${id}/rechazar`, { motivo: "Otra vez" })).datos.repetido, true);
    assert.equal((await admin("POST", `/reclamos/${id}/aprobar`)).status, 409);
    assert.equal((await generar(S1)).datos.corte.descuentosCentavos, 0);
    assert.equal((await reclamar(p.id, 1000)).status, 201);
    assert.equal((await admin("GET", "/reclamos?estado=RECHAZADO")).datos.reclamos.length, 1);
    assert.equal((await admin("GET", "/reclamos")).datos.reclamos.length, 2);
    assert.equal((await admin("GET", "/reclamos?estado=OTRO")).status, 400);
  });

  test("alta de reclamo: datos inválidos, pedido en curso, monto máximo y doble toque", async () => {
    const p = await entregado(S1);
    for (const otros of [{ motivo: "" }, { evidencia: undefined }, { montoDescontarCentavos: 10.5 }, { montoDescontarCentavos: 0 }, { pedidoId: "1" }]) {
      assert.equal((await reclamar(p.id, 1000, otros)).status, 400, JSON.stringify(otros));
    }
    assert.equal((await reclamar(999, 1000)).status, 404);
    const enCurso = await crearPedido(prisma, { restauranteId: a, repartidorId, estado: "RECOGIDO", dia: S1 });
    assert.equal((await reclamar(enCurso.id, 1000)).status, 409);
    assert.equal((await reclamar(p.id, 33001)).status, 400); // comida + envío = $330

    const dobles = await Promise.all([reclamar(p.id, 30000), reclamar(p.id, 30000)]);
    assert.deepEqual(dobles.map((r) => r.status).sort(), [201, 409]);
    const { id } = dobles.find((r) => r.status === 201).datos.reclamo;
    await admin("POST", `/reclamos/${id}/aprobar`);
    assert.equal((await reclamar(p.id, 3001)).status, 400); // quedan $30
    assert.equal((await reclamar(p.id, 3000)).status, 201);
    for (const accion of ["aprobar", "rechazar"]) {
      assert.equal((await admin("POST", `/reclamos/999/${accion}`, { motivo: "x" })).status, 404);
    }
  });

  // --- Pagar y consultar ---

  test("pagar exige comprobante; repetirlo, también a la vez, conserva el primer pago", async () => {
    await entregado(S1);
    const { id } = (await generar(S1)).datos.corte;
    const pagar = (cuerpo) => admin("POST", `/cortes/${id}/pagar`, cuerpo);
    assert.equal((await pagar({})).status, 400);
    const r = await Promise.all([pagar({ comprobante: "SPEI 1" }), pagar({ comprobante: "SPEI 1" })]);
    assert.deepEqual(r.map((x) => x.datos.repetido).sort(), [false, true]);
    ahora = mediodia("2026-12-01");
    const tarde = await pagar({ comprobante: "SPEI 2" });
    assert.equal(tarde.datos.corte.estado, "PAGADO");
    assert.equal(tarde.datos.corte.fechaPago, mediodia("2026-11-30").toISOString());

    const pagos = await prisma.auditoria.findMany({ where: { entidad: "Corte", accion: "PAGADO" } });
    assert.equal(pagos.length, 1);
    assert.deepEqual([pagos[0].valorNuevo.montoCentavos, pagos[0].valorNuevo.comprobante], [3000, "SPEI 1"]);
    assert.equal((await admin("POST", "/cortes/999/pagar", { comprobante: "x" })).status, 404);
  });

  test("consultar la semana: guardados, estimados y por qué no se puede generar, incluso suspendidos", async () => {
    const otro = await prisma.restaurante.create({ data: { nombre: "Otra", direccion: "X", contacto: "Y", estado: "SUSPENDIDO" } });
    await prisma.restaurante.create({ data: { nombre: "Sin movimientos", direccion: "X", contacto: "Y" } });
    await entregado(S2);
    await entregado(S1, otro.id);
    await entregado(S2, otro.id);
    await generar(S2);

    const { datos } = await admin("GET", `/cortes?semana=${S2}`);
    assert.equal(datos.cortes.length, 2);
    const [propio, suspendido] = [a, otro.id].map((id) => datos.cortes.find((c) => c.restaurante.id === id));
    assert.deepEqual([propio.estimado, propio.generable, propio.aPagarCentavos], [false, false, 3000]);
    assert.deepEqual([suspendido.id, suspendido.estimado, suspendido.generable], [null, true, false]);
    assert.match(suspendido.razonNoGenerable, /Primero genera/);
    assert.equal(await prisma.corte.count(), 1); // consultar no genera
    assert.equal((await generar(S1, otro.id)).status, 201); // un restaurante suspendido sigue debiendo
    assert.equal((await admin("GET", `/cortes?semana=${S2}`)).datos.cortes.find((c) => c.restaurante.id === otro.id).generable, true);
  });
});
