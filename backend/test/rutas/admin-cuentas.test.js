const { test, describe, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { crearApp } = require("../../src/app");
const { leerIne } = require("../../src/ine");
const {
  crearClientePrueba,
  verificarBase,
  verificarParalelismo,
  limpiarTablas,
  crearPedidoEjemplo,
  crearPedido,
} = require("../ayudantes/baseDatos");

const TOKEN = crypto.randomBytes(32).toString("hex");
const VARIABLES = ["NODE_ENV", "PEDIMO_ADMIN_TOKEN"];
const DIA = "2026-11-25";

describe("cuentas, entregas y reportes en /api/admin, en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let entornoOriginal;
  let restauranteId;
  let repartidorId;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await verificarParalelismo(prisma);
    servidor = crearApp(prisma).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api/admin`;
  });

  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });

  // Cada prueba empieza con el ejemplo del documento ENTREGADO: el repartidor gana $27 y debe entregar $3.
  beforeEach(async () => {
    entornoOriginal = VARIABLES.map((v) => [v, process.env[v]]);
    process.env.NODE_ENV = "test";
    process.env.PEDIMO_ADMIN_TOKEN = TOKEN;
    await limpiarTablas(prisma);
    const ejemplo = await crearPedidoEjemplo(prisma, { estado: "ENTREGADO", asignado: true });
    restauranteId = ejemplo.restaurante.id;
    repartidorId = ejemplo.repartidor.id;
  });
  afterEach(() => {
    for (const [clave, valor] of entornoOriginal) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
  });

  async function admin(metodo, ruta, cuerpo, token = TOKEN) {
    const r = await fetch(`${base}${ruta}`, {
      method: metodo,
      headers: { "X-Admin-Token": token, ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, texto, datos: JSON.parse(texto) };
  }
  const cuenta = async (id = repartidorId) => (await admin("GET", `/repartidores/${id}/cuenta`)).datos;
  const entregar = (idRegistro, montoCentavos, id = repartidorId) =>
    admin("POST", `/repartidores/${id}/entregas`, { idRegistro, montoCentavos });
  const pedido = (estado, dia = DIA) => crearPedido(prisma, { restauranteId, repartidorId, estado, dia });
  const otroRepartidor = () => prisma.repartidor.create({ data: { nombre: "Otro", telefono: "1", ...leerIne("OTRA00000000000000") } });

  test("401 sin token válido", async () => {
    const malo = "x".repeat(64);
    assert.equal((await admin("GET", `/repartidores/${repartidorId}/cuenta`, undefined, malo)).status, 401);
    assert.equal((await admin("POST", `/repartidores/${repartidorId}/entregas`, { idRegistro: "e", montoCentavos: 100 }, malo)).status, 401);
    assert.equal((await admin("GET", `/reportes?desde=${DIA}&hasta=${DIA}`, undefined, malo)).status, 401);
  });

  // --- Cuenta ---

  test("cuenta del ejemplo de $300 a 2 km, con el capital de un pedido RECOGIDO", async () => {
    await pedido("RECOGIDO");
    await pedido("ASIGNADO");
    await pedido("CANCELADO");
    const c = await cuenta();
    assert.equal(c.repartidor.capitalMaximoCentavos, 50000);
    assert.deepEqual(
      [c.pedidosEntregados, c.pedidosActivos, c.gananciaCentavos, c.comisionGeneradaCentavos, c.comisionEntregadaCentavos, c.pendienteCentavos, c.capitalUsadoCentavos],
      [1, 2, 2700, 300, 0, 300, 30000]
    );
    assert.deepEqual(c.entregas, []);
    assert.deepEqual(Object.keys(c.repartidor).filter((campo) => /^ine/.test(campo)), []);
    assert.equal((await admin("GET", "/repartidores/999/cuenta")).status, 404);
    assert.equal((await admin("GET", "/repartidores/abc/cuenta")).status, 400);
  });

  test("pago anticipado: la comida no usa capital del repartidor; ganancia y comisión siguen igual", async () => {
    await pedido("RECOGIDO");
    for (const estado of ["RECOGIDO", "ENTREGADO"]) {
      const { id } = await pedido(estado);
      await prisma.pedido.update({ where: { id }, data: { pagadoAnticipado: true } });
    }
    const c = await cuenta();
    // Dos ENTREGADO (el del ejemplo y el anticipado); de los dos RECOGIDO, solo el normal usa capital.
    assert.deepEqual(
      [c.pedidosEntregados, c.pedidosActivos, c.gananciaCentavos, c.comisionGeneradaCentavos, c.pendienteCentavos, c.capitalUsadoCentavos],
      [2, 2, 5400, 600, 600, 30000]
    );
  });

  // --- Entregas ---

  test("entrega parcial: baja lo pendiente y la siguiente puede completar", async () => {
    const parcial = await entregar("e-1", 100);
    assert.equal(parcial.status, 201);
    assert.equal(parcial.datos.entrega.montoPendienteCentavos, 200);
    let c = await cuenta();
    assert.deepEqual([c.comisionEntregadaCentavos, c.pendienteCentavos, c.gananciaCentavos], [100, 200, 2700]);

    assert.equal((await entregar("e-2", 200)).datos.entrega.montoPendienteCentavos, 0);
    c = await cuenta();
    assert.deepEqual([c.comisionEntregadaCentavos, c.pendienteCentavos], [300, 0]);
    assert.deepEqual(c.entregas.map((e) => e.montoEntregadoCentavos), [200, 100]); // la más reciente primero
    const auditoria = await prisma.auditoria.findMany({ where: { entidad: "EntregaEfectivo" } });
    assert.equal(auditoria.length, 2);
    assert.ok(auditoria.every((a) => a.usuario === "administrador"));
  });

  test("doble toque con el mismo idRegistro: una sola entrega, también a la vez y aunque ya no quede saldo", async () => {
    const dobles = await Promise.all([entregar("e-1", 300), entregar("e-1", 300)]);
    assert.deepEqual(dobles.map((r) => r.status).sort(), [200, 201]);
    assert.deepEqual(dobles[0].datos.entrega, dobles[1].datos.entrega);

    const reintento = await entregar("e-1", 300);
    assert.equal(reintento.status, 200);
    assert.equal(reintento.datos.repetido, true);
    assert.deepEqual(reintento.datos.entrega, dobles[0].datos.entrega);
    assert.equal((await cuenta()).pendienteCentavos, 0);
    assert.equal(await prisma.entregaEfectivo.count(), 1);
    assert.equal(await prisma.auditoria.count({ where: { entidad: "EntregaEfectivo" } }), 1);
  });

  test("dos entregas reales del mismo monto con idRegistro distintos: ambas cuentan", async () => {
    const r = await Promise.all([entregar("e-1", 100), entregar("e-2", 100)]);
    assert.deepEqual(r.map((x) => x.status), [201, 201]);
    assert.deepEqual(r.map((x) => x.datos.entrega.montoPendienteCentavos).sort(), [100, 200]);
    const c = await cuenta();
    assert.deepEqual([c.comisionEntregadaCentavos, c.pendienteCentavos, c.entregas.length], [200, 100, 2]);
  });

  test("entrega mayor a lo pendiente: 409 sin guardar; dos simultáneas no dejan saldo negativo", async () => {
    const r = await entregar("e-1", 301);
    assert.equal(r.status, 409);
    assert.equal(r.datos.pendienteCentavos, 300);
    assert.match(r.datos.error, /\$3\.00/);
    assert.equal(await prisma.entregaEfectivo.count(), 0);

    const dobles = await Promise.all([entregar("e-2", 200), entregar("e-3", 200)]);
    assert.deepEqual(dobles.map((x) => x.status).sort(), [201, 409]);
    assert.equal((await cuenta()).pendienteCentavos, 100);
    assert.equal((await entregar("e-1", 100)).status, 201); // el id rechazado se puede usar con el monto corregido
  });

  test("mismo idRegistro con otro monto: 409 y la entrega guardada no cambia", async () => {
    const { entrega } = (await entregar("e-1", 100)).datos;
    for (const monto of [50, 150, 1000]) {
      const r = await entregar("e-1", monto);
      assert.equal(r.status, 409);
      assert.ok(r.datos.error.includes("otro monto ($1.00)"));
    }
    const c = await cuenta();
    assert.deepEqual([c.comisionEntregadaCentavos, c.pendienteCentavos], [100, 200]);
    assert.deepEqual(c.entregas, [entrega]);
    assert.equal(await prisma.auditoria.count({ where: { entidad: "EntregaEfectivo" } }), 1);
    assert.equal((await entregar("e-1", 100)).datos.repetido, true); // con los mismos datos sí es un reintento

    const simultaneas = await Promise.all([entregar("e-2", 50), entregar("e-2", 60)]);
    assert.deepEqual(simultaneas.map((x) => x.status).sort(), [201, 409]);
  });

  test("el idRegistro de otro repartidor da 409 y su cuenta no se mezcla", async () => {
    const otro = await otroRepartidor();
    await crearPedido(prisma, { restauranteId, repartidorId: otro.id, estado: "ENTREGADO" });
    assert.equal((await entregar("e-1", 100)).status, 201);
    const r = await entregar("e-1", 100, otro.id);
    assert.equal(r.status, 409);
    assert.equal(r.datos.entrega, undefined);
    assert.equal((await cuenta(otro.id)).pendienteCentavos, 300);

    const simultaneas = await Promise.all([entregar("e-9", 100), entregar("e-9", 100, otro.id)]);
    assert.deepEqual(simultaneas.map((x) => x.status).sort(), [201, 409]);
  });

  test("entrega: datos inválidos 400 y repartidor inexistente 404; un suspendido sí puede entregar", async () => {
    for (const monto of [0, -100, 10.5, "100", undefined]) assert.equal((await entregar("e-1", monto)).status, 400);
    for (const id of [undefined, "", 5, "x".repeat(101)]) assert.equal((await entregar(id, 100)).status, 400);
    assert.equal((await admin("POST", `/repartidores/${repartidorId}/entregas`)).status, 400);
    assert.equal((await entregar("e-1", 100, 999)).status, 404);
    await prisma.repartidor.update({ where: { id: repartidorId }, data: { estado: "SUSPENDIDO" } });
    assert.equal((await entregar("e-1", 300)).status, 201);
  });

  // --- Reportes ---

  const reporte = (desde, hasta) => admin("GET", `/reportes?desde=${desde}&hasta=${hasta}`);
  const reclamo = async (montoDescontar, creadoEn, estado = "APROBADO") => {
    const { id } = await prisma.pedido.findFirst();
    return prisma.reclamo.create({ data: { pedidoId: id, motivo: "x", evidencia: "x", montoDescontar, estado, creadoEn: new Date(creadoEn) } });
  };

  test("reporte del ejemplo de $300 a 2 km, menos un reclamo aprobado", async () => {
    await pedido("CANCELADO");
    await pedido("RECOGIDO");
    await reclamo("10.50", `${DIA}T18:00:00Z`);
    await reclamo("99.00", `${DIA}T18:00:00Z`, "ABIERTO");
    await reclamo("99.00", `${DIA}T18:00:00Z`, "RECHAZADO");
    const r = await reporte(DIA, DIA);
    assert.equal(r.status, 200);
    assert.deepEqual(r.datos, {
      ok: true,
      desde: DIA,
      hasta: DIA,
      pedidosEntregados: 1,
      ventasCentavos: 30000,
      comisionesRestauranteCentavos: 3000,
      comisionesEnvioCentavos: 300,
      reclamosAprobados: 1,
      reclamosAprobadosCentavos: 1050,
      utilidadCentavos: 2250,
    });
  });

  test("reporte: incluye ambos días y usa el día de México para los reclamos", async () => {
    await pedido("ENTREGADO", "2026-11-24");
    await pedido("ENTREGADO", "2026-11-26");
    await pedido("ENTREGADO", "2026-11-27");
    await reclamo("1.00", "2026-11-25T05:59:59Z"); // martes 24, 11:59:59 pm
    await reclamo("2.00", "2026-11-25T06:00:00Z"); // miércoles 25, 12 am
    await reclamo("4.00", "2026-11-27T05:59:59Z"); // jueves 26, 11:59:59 pm
    await reclamo("8.00", "2026-11-27T06:00:00Z"); // viernes 27, 12 am
    const { datos } = await reporte(DIA, "2026-11-26");
    assert.deepEqual([datos.pedidosEntregados, datos.reclamosAprobadosCentavos], [2, 600]);
  });

  test("reporte: periodo vacío en ceros e inválido 400", async () => {
    assert.equal((await reporte("2026-01-01", "2026-01-31")).datos.utilidadCentavos, 0);
    assert.equal((await admin("GET", "/reportes")).status, 400);
    for (const [d, h] of [[DIA, "2026-11-24"], ["2026-02-30", DIA], [DIA, "hoy"], ["2025-01-01", "2026-01-02"]]) {
      assert.equal((await reporte(d, h)).status, 400, `${d} ${h}`);
    }
    assert.equal((await reporte("2025-01-01", "2026-01-01")).status, 200); // 366 días
  });
});
