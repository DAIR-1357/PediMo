const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { MAX_ABIERTOS } = require("../../src/rutas/soporte");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, crearPedido } = require("../ayudantes/baseDatos");

const REPORTE = { categoria: "PEDIDO", descripcion: "El cliente no contesta" };

describe("soporte en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let repartidor;
  let restaurante;
  let pedido;
  let comoRepartidor;
  let comoNegocio;
  let comoAdmin;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    servidor = crearApp(prisma).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });

  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });

  beforeEach(async () => {
    await limpiarTablas(prisma);
    // limpiarTablas no borra la credencial del administrador, que no tiene dueño.
    await prisma.credencial.deleteMany({ where: { rol: "ADMINISTRADOR" } });
    ({ repartidor, restaurante, pedido } = await crearPedidoEjemplo(prisma, { estado: "ASIGNADO", asignado: true }));
    comoRepartidor = cliente("/repartidor", await autorizar(prisma, "REPARTIDOR", repartidor.id));
    comoNegocio = cliente("/restaurante", await autorizar(prisma, "RESTAURANTE", restaurante.id));
    comoAdmin = cliente("/admin", await autorizar(prisma, "ADMINISTRADOR"));
  });

  /** Devuelve (ruta, cuerpo?) => { status, ...respuesta }. Con cuerpo es POST. */
  const cliente = (prefijo, encabezados) => async (ruta, cuerpo) => {
    const r = await fetch(base + prefijo + ruta, {
      method: cuerpo ? "POST" : "GET",
      headers: { ...encabezados, "Content-Type": "application/json" },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    });
    return { status: r.status, ...(await r.json()) };
  };

  test("sin sesión responde 401", async () => {
    for (const prefijo of ["/repartidor", "/restaurante", "/admin"]) {
      assert.equal((await cliente(prefijo, {})("/soporte")).status, 401, prefijo);
    }
    assert.equal((await cliente("/repartidor", {})("/soporte", { ...REPORTE, idRegistro: "a" })).status, 401);
    assert.equal((await cliente("/admin", {})("/soporte/1/resolver", { respuesta: "x" })).status, 401);
  });

  test("repartidor y negocio reportan, con o sin pedido, y cada uno ve solo lo suyo", async () => {
    const a = await comoRepartidor("/soporte", { ...REPORTE, idRegistro: "a", pedidoId: pedido.id });
    assert.equal(a.status, 201);
    assert.equal(a.reporte.estado, "ABIERTO");
    assert.equal(a.reporte.pedidoId, pedido.id);
    // El dueño que venga en el cuerpo se ignora.
    const b = await comoNegocio("/soporte", { categoria: "APP", descripcion: " No abre ", idRegistro: "b", repartidorId: repartidor.id });
    assert.equal(b.status, 201);
    assert.equal(b.reporte.descripcion, "No abre");
    assert.deepEqual((await comoRepartidor("/soporte")).reportes, [a.reporte]);
    assert.deepEqual((await comoNegocio("/soporte")).reportes, [b.reporte]);
  });

  test("rechaza datos inválidos sin guardar nada", async () => {
    const casos = [
      {},
      { categoria: "OTRA" },
      { descripcion: "  " },
      { descripcion: "x".repeat(1001) },
      { pedidoId: "1" },
      { pedidoId: 0 },
      { idRegistro: undefined },
    ];
    for (const caso of casos.slice(1)) {
      const r = await comoRepartidor("/soporte", { ...REPORTE, idRegistro: "a", ...caso });
      assert.equal(r.status, 400, JSON.stringify(caso));
      assert.equal(typeof r.error, "string");
    }
    assert.equal((await comoRepartidor("/soporte", casos[0])).status, 400);
    assert.equal(await prisma.reporteSoporte.count(), 0);
  });

  test("un pedido ajeno responde igual que uno inexistente", async () => {
    const ajeno = await crearPedido(prisma, { restauranteId: restaurante.id });
    const otro = await prisma.restaurante.create({ data: { nombre: "Otro", direccion: "B", contacto: "C" } });
    const deOtro = await crearPedido(prisma, { restauranteId: otro.id });
    const inexistente = await comoRepartidor("/soporte", { ...REPORTE, idRegistro: "a", pedidoId: 999999 });
    assert.equal(inexistente.status, 404);
    assert.deepEqual(await comoRepartidor("/soporte", { ...REPORTE, idRegistro: "a", pedidoId: ajeno.id }), inexistente);
    assert.deepEqual(await comoNegocio("/soporte", { ...REPORTE, idRegistro: "a", pedidoId: deOtro.id }), inexistente);
  });

  test("el mismo idRegistro no duplica, tampoco a la vez, y no muestra el reporte de otro", async () => {
    const enviar = () => comoRepartidor("/soporte", { ...REPORTE, idRegistro: "a" });
    const respuestas = await Promise.all([enviar(), enviar()]);
    assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 201]);
    assert.equal(respuestas[0].reporte.id, respuestas[1].reporte.id);
    const otro = await comoNegocio("/soporte", { ...REPORTE, idRegistro: "a" });
    assert.equal(otro.status, 409);
    assert.equal(otro.reporte, undefined);
    assert.equal(await prisma.reporteSoporte.count(), 1);
  });

  test("máximo de abiertos por cuenta, también con envíos simultáneos", async () => {
    const envios = Array.from({ length: MAX_ABIERTOS + 1 }, (_, i) => comoRepartidor("/soporte", { ...REPORTE, idRegistro: `r${i}` }));
    const estados = (await Promise.all(envios)).map((r) => r.status);
    assert.equal(estados.filter((s) => s === 201).length, MAX_ABIERTOS);
    assert.equal(estados.filter((s) => s === 429).length, 1);
    assert.equal((await comoNegocio("/soporte", { ...REPORTE, idRegistro: "n" })).status, 201); // el tope es de cada cuenta
    const { reportes } = await comoRepartidor("/soporte");
    await comoAdmin(`/soporte/${reportes[0].id}/resolver`, { respuesta: "Listo" });
    assert.equal((await comoRepartidor("/soporte", { ...REPORTE, idRegistro: "nuevo" })).status, 201);
  });

  test("el repartidor con perfil incompleto puede reportar", async () => {
    await prisma.repartidor.update({ where: { id: repartidor.id }, data: { perfilPendiente: true } });
    assert.equal((await comoRepartidor("/soporte", { ...REPORTE, idRegistro: "a" })).status, 201);
  });

  test("el administrador ve quién reporta, resuelve una vez y la persona ve la respuesta", async () => {
    await prisma.credencial.update({ where: { repartidorId: repartidor.id }, data: { telefonoAcceso: "7471234567" } });
    const { reporte } = await comoRepartidor("/soporte", { ...REPORTE, idRegistro: "a", pedidoId: pedido.id });
    await comoNegocio("/soporte", { ...REPORTE, idRegistro: "b" });

    const { reportes } = await comoAdmin("/soporte?estado=ABIERTO");
    assert.equal(reportes.length, 2);
    assert.deepEqual(reportes[0].autor, { rol: "REPARTIDOR", id: repartidor.id, nombre: repartidor.nombre, telefono: "7471234567" });
    assert.equal(reportes[0].diaPedido, "2026-11-25");
    assert.deepEqual(reportes[1].autor, { rol: "RESTAURANTE", id: restaurante.id, nombre: restaurante.nombre, telefono: null });
    assert.equal((await comoAdmin("/soporte?estado=OTRO")).status, 400);

    const ruta = `/soporte/${reporte.id}/resolver`;
    assert.equal((await comoAdmin(ruta, { respuesta: " " })).status, 400);
    assert.equal((await comoAdmin("/soporte/999999/resolver", { respuesta: "x" })).status, 404);
    const estados = await Promise.all([comoAdmin(ruta, { respuesta: "Ya contestó" }), comoAdmin(ruta, { respuesta: "Ya contestó" })]);
    assert.deepEqual(estados.map((r) => r.status).sort(), [200, 409]);

    const [visto] = (await comoRepartidor("/soporte")).reportes;
    assert.equal(visto.estado, "RESUELTO");
    assert.equal(visto.respuesta, "Ya contestó");
    assert.notEqual(visto.resueltoEn, null);
    assert.equal((await comoAdmin("/soporte?estado=ABIERTO")).reportes.length, 1);
    assert.equal((await comoAdmin("/soporte")).reportes.length, 2);

    const auditoria = await prisma.auditoria.findMany({ where: { entidad: "ReporteSoporte" } });
    assert.equal(auditoria.length, 1);
    assert.ok(!JSON.stringify(auditoria).includes(REPORTE.descripcion));
  });
});
