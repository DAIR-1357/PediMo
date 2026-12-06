const { test, describe, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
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

const LUNES = "2026-11-30";
const DOMINGO = "2026-12-06";
const LUNES_SIGUIENTE = "2026-12-07";
const AVISO = "la transferencia debe devolverse fuera del sistema";

describe("cancelación, ventas, corte y reclamos del restaurante en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let entornoOriginal;
  let a; // id del restaurante A
  let b;
  let repartidorId;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    servidor = crearApp(prisma).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api/restaurante`;
  });

  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });

  beforeEach(async () => {
    entornoOriginal = { NODE_ENV: process.env.NODE_ENV, PEDIMO_ID_POR_ENCABEZADO: process.env.PEDIMO_ID_POR_ENCABEZADO };
    process.env.NODE_ENV = "test";
    process.env.PEDIMO_ID_POR_ENCABEZADO = "true";
    await limpiarTablas(prisma);
    // El pedido de ejemplo queda en 2026-11-25, fuera de las semanas que se prueban.
    const ejemplo = await crearPedidoEjemplo(prisma);
    a = ejemplo.restaurante.id;
    repartidorId = ejemplo.repartidor.id;
    b = (await prisma.restaurante.create({ data: { nombre: "Otra fonda", direccion: "Centro 2", contacto: "555-0009" } })).id;
  });
  afterEach(() => {
    for (const [clave, valor] of Object.entries(entornoOriginal)) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
  });

  async function pedir(ruta, restauranteId, cuerpo) {
    const r = await fetch(`${base}${ruta}`, {
      method: cuerpo === undefined ? "GET" : "POST",
      headers: {
        "X-Restaurante-Id": String(restauranteId),
        ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, texto, datos: JSON.parse(texto) };
  }

  const cancelar = (id, restauranteId = a, cuerpo = { motivo: "Se acabó el guisado" }) =>
    pedir(`/pedidos/${id}/cancelar`, restauranteId, cuerpo);

  /** Pedido de $300 a 2 km, comisión $30. */
  const nuevo = (estado, dia = LUNES, restauranteId = a) =>
    crearPedido(prisma, { restauranteId, estado, dia, repartidorId: estado === "PENDIENTE" ? null : repartidorId });

  const reclamo = (pedidoId, datos = {}) =>
    prisma.reclamo.create({
      data: {
        pedidoId,
        motivo: "Comida incorrecta",
        evidencia: "Mensaje del cliente",
        montoDescontar: "10.50",
        estado: "APROBADO",
        creadoEn: new Date(`${LUNES}T18:00:00Z`),
        ...datos,
      },
    });

  // --- Cancelar ---

  test("cancela desde PENDIENTE y ASIGNADO, con motivo y Auditoría, sin mostrar la clave", async () => {
    for (const estado of ["PENDIENTE", "ASIGNADO"]) {
      const { id } = await nuevo(estado);
      const { status, datos, texto } = await cancelar(id, a, { motivo: "  Se acabó el guisado " });
      assert.equal(status, 200, estado);
      assert.equal(datos.pedido.estado, "CANCELADO");
      assert.equal(datos.pedido.motivoCancelacion, "Se acabó el guisado");
      assert.equal("aviso" in datos, false);
      assert.ok(!texto.includes(CLAVE_PRUEBA));

      const registros = await prisma.auditoria.findMany({ where: { entidadId: String(id) } });
      assert.equal(registros.length, 1);
      assert.equal(registros[0].accion, `CAMBIO_ESTADO ${estado} → CANCELADO`);
      assert.equal(registros[0].usuario, `restaurante:${a}`);
      assert.equal(registros[0].valorAnterior.estado, estado);
      assert.ok(!JSON.stringify(registros[0]).includes(CLAVE_PRUEBA));
    }
  });

  test("409 desde RECOGIDO, ENTREGADO, CANCELADO y DEVUELTO, sin cambiar nada", async () => {
    for (const estado of ["RECOGIDO", "ENTREGADO", "CANCELADO", "DEVUELTO"]) {
      const { id } = await nuevo(estado);
      const { status, datos } = await cancelar(id);
      assert.equal(status, 409, estado);
      assert.match(datos.error, new RegExp(estado));
      const p = await prisma.pedido.findUnique({ where: { id } });
      assert.equal(p.estado, estado);
      assert.equal(p.motivoCancelacion, null);
    }
    assert.equal(await prisma.auditoria.count(), 0);
  });

  test("400 sin motivo", async () => {
    const { id } = await nuevo("PENDIENTE");
    for (const cuerpo of [{}, { motivo: "   " }, { motivo: 5 }, { motivo: "x".repeat(301) }]) {
      assert.equal((await cancelar(id, a, cuerpo)).status, 400, JSON.stringify(cuerpo));
    }
    assert.equal((await prisma.pedido.findUnique({ where: { id } })).estado, "PENDIENTE");
  });

  test("un pedido pagado por anticipado incluye el aviso de devolver la transferencia", async () => {
    const { id } = await nuevo("PENDIENTE");
    await prisma.pedido.update({ where: { id }, data: { pagadoAnticipado: true } });
    const { status, datos } = await cancelar(id);
    assert.equal(status, 200);
    assert.equal(datos.aviso, AVISO);
  });

  test("dos cancelaciones simultáneas: solo una pasa", async () => {
    await verificarParalelismo(prisma);
    const { id } = await nuevo("ASIGNADO");
    const respuestas = await Promise.all([cancelar(id, a, { motivo: "uno" }), cancelar(id, a, { motivo: "dos" })]);
    assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
    const ganadora = respuestas.find((r) => r.status === 200);
    assert.equal((await prisma.pedido.findUnique({ where: { id } })).motivoCancelacion, ganadora.datos.pedido.motivoCancelacion);
    assert.equal(await prisma.auditoria.count(), 1);
  });

  test("si el repartidor recoge mientras el restaurante cancela, la cancelación espera y responde 409", async () => {
    const { id } = await nuevo("ASIGNADO");
    let respuesta;
    await prisma.$transaction(async (tx) => {
      await aplicarCambio(tx, {
        idCambio: "recoge-1", pedidoId: id, repartidorId, estadoNuevo: "RECOGIDO", creadoEnCliente: new Date(),
      });
      // La fila sigue bloqueada: la cancelación no puede terminar antes que esta transacción.
      respuesta = cancelar(id);
      const primero = await Promise.race([respuesta.then(() => "cancelación"), new Promise((r) => setTimeout(r, 300, "espera"))]);
      assert.equal(primero, "espera");
    });
    assert.equal((await respuesta).status, 409);
    assert.equal((await prisma.pedido.findUnique({ where: { id } })).estado, "RECOGIDO");
  });

  test("404 al cancelar un pedido de otro restaurante o inexistente, con la misma respuesta", async () => {
    const { id } = await nuevo("PENDIENTE");
    const ajeno = await cancelar(id, b);
    const inexistente = await cancelar(999999, b);
    assert.equal(ajeno.status, 404);
    assert.deepEqual(ajeno.datos, inexistente.datos);
    assert.equal((await prisma.pedido.findUnique({ where: { id } })).estado, "PENDIENTE");
  });

  // --- Ventas ---

  test("ventas del día: solo ENTREGADO suma comisión y no se mezclan días ni restaurantes", async () => {
    await nuevo("ENTREGADO");
    for (const estado of ["PENDIENTE", "ASIGNADO", "RECOGIDO", "CANCELADO"]) await nuevo(estado);
    await nuevo("ENTREGADO", "2026-12-01");
    await nuevo("ENTREGADO", LUNES, b);

    const { status, datos } = await pedir(`/ventas?dia=${LUNES}`, a);
    assert.equal(status, 200);
    assert.deepEqual(datos, {
      ok: true,
      dia: LUNES,
      entregados: { pedidos: 1, montoComidaCentavos: 30000, comisionCentavos: 3000 },
      enCurso: { pedidos: 3, montoComidaCentavos: 90000 },
      cancelados: { pedidos: 1, montoComidaCentavos: 30000 },
    });
    assert.equal((await pedir("/ventas", a)).status, 400);
  });

  // --- Corte ---

  test("corte estimado: lunes a domingo, plazo el martes y solo pedidos ENTREGADO propios", async () => {
    await nuevo("ENTREGADO", LUNES);
    await nuevo("ENTREGADO", DOMINGO);
    await nuevo("ENTREGADO", "2026-11-29");
    await nuevo("ENTREGADO", LUNES_SIGUIENTE);
    await nuevo("ENTREGADO", LUNES, b);
    await nuevo("RECOGIDO", DOMINGO);
    await cancelar((await nuevo("PENDIENTE", DOMINGO)).id);

    const { status, datos } = await pedir(`/corte?semana=${LUNES}`, a);
    assert.equal(status, 200);
    assert.deepEqual(datos, {
      ok: true,
      estimado: true,
      estado: null,
      fechaPago: null,
      periodoInicio: LUNES,
      periodoFin: DOMINGO,
      plazoPago: "2026-12-08",
      entregados: { pedidos: 2, montoComidaCentavos: 60000, comisionCentavos: 6000 },
      enCurso: { pedidos: 1, montoComidaCentavos: 30000 },
      cancelados: { pedidos: 1, montoComidaCentavos: 30000 },
      comisionCentavos: 6000,
      descuentosCentavos: 0,
      saldoAnteriorCentavos: 0,
      aPagarCentavos: 6000,
      saldoAFavorCentavos: 0,
    });
    assert.equal(await prisma.corte.count(), 0); // consultar no crea el corte
  });

  test("corte estimado: descuenta reclamos aprobados propios, en una sola semana", async () => {
    const propio = await nuevo("ENTREGADO");
    const ajeno = await nuevo("ENTREGADO", LUNES, b);
    await reclamo(propio.id);
    await reclamo(propio.id, { estado: "ABIERTO" });
    await reclamo(propio.id, { estado: "RECHAZADO" });
    await reclamo(ajeno.id, { montoDescontar: "5.00" });

    const { datos } = await pedir(`/corte?semana=${LUNES}`, a);
    assert.equal(datos.descuentosCentavos, 1050);
    assert.equal(datos.aPagarCentavos, 1950);
    assert.equal((await pedir(`/corte?semana=${LUNES_SIGUIENTE}`, a)).datos.descuentosCentavos, 0);
  });

  test("corte guardado: muestra sus montos y lo aprobado después pasa a la semana siguiente", async () => {
    const pedido = await nuevo("ENTREGADO");
    const corte = await prisma.corte.create({
      data: {
        restauranteId: a, periodoInicio: new Date(LUNES), periodoFin: new Date(DOMINGO),
        comisionTotal: "45.00", descuentos: "5.00", estado: "PAGADO", fechaPago: new Date("2026-12-08T18:00:00Z"),
      },
    });
    await reclamo(pedido.id, { corteId: corte.id, montoDescontar: "5.00" });
    await reclamo(pedido.id);

    const { datos } = await pedir(`/corte?semana=${LUNES}`, a);
    assert.equal(datos.estimado, false);
    assert.equal(datos.estado, "PAGADO");
    assert.equal(datos.fechaPago, "2026-12-08T18:00:00.000Z");
    assert.deepEqual([datos.comisionCentavos, datos.descuentosCentavos, datos.aPagarCentavos], [4500, 500, 4000]);

    assert.equal((await pedir(`/corte?semana=${LUNES_SIGUIENTE}`, a)).datos.descuentosCentavos, 1050);
    assert.equal((await pedir(`/corte?semana=${LUNES}`, b)).datos.estimado, true); // el corte de A no se ve desde B
  });

  test("corte: 400 si semana falta, es inválida o no es lunes", async () => {
    for (const ruta of ["/corte", "/corte?semana=hoy", `/corte?semana=${DOMINGO}`]) {
      assert.equal((await pedir(ruta, a)).status, 400, ruta);
    }
  });

  // --- Reclamos ---

  test("reclamos: solo los propios y solo lectura", async () => {
    const propio = await nuevo("ENTREGADO");
    const { id } = await reclamo(propio.id);
    await reclamo((await nuevo("ENTREGADO", LUNES, b)).id);

    const { status, datos } = await pedir("/reclamos", a);
    assert.equal(status, 200);
    assert.deepEqual(datos.reclamos, [{
      id,
      pedidoId: propio.id,
      diaPedido: LUNES,
      motivo: "Comida incorrecta",
      evidencia: "Mensaje del cliente",
      montoDescontarCentavos: 1050,
      estado: "APROBADO",
      semanaCorte: null,
      creadoEn: `${LUNES}T18:00:00.000Z`,
    }]);

    const r = await fetch(`${base}/reclamos`, { method: "POST", headers: { "X-Restaurante-Id": String(a) } });
    assert.equal(r.status, 404);
    assert.equal(await prisma.reclamo.count(), 2);
  });
});
