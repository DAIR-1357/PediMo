// Formulario de la página pública y sus mensajes en el panel.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { limpiar } = require("../../src/limpieza");
const { sembrar } = require("../ayudantes/reglas");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo } = require("../ayudantes/baseDatos");

const MENSAJE = { nombre: "Xóchitl", telefono: "747 123 4567", correo: "", motivo: "NEGOCIO", mensaje: "Tengo una panadería" };
const DIA_MS = 24 * 60 * 60 * 1000;

describe("mensajes de contacto en pedimo_test", () => {
  let prisma, servidor, base, ahora;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma);
  });
  after(async () => {
    await new Promise((r) => servidor?.close(r));
    await prisma?.$disconnect();
  });
  // Un servidor por prueba: el límite por IP vive en su memoria.
  beforeEach(async () => {
    ahora = new Date("2026-12-16T18:00:00Z");
    await limpiarTablas(prisma);
    await new Promise((r) => (servidor ? servidor.close(r) : r()));
    servidor = crearApp(prisma, { ahora: () => ahora }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });

  async function llamar(metodo, ruta, cuerpo, encabezados = {}) {
    const r = await fetch(base + ruta, {
      method: metodo, headers: { "Content-Type": "application/json", ...encabezados }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    });
    return { status: r.status, datos: await r.json() };
  }
  const enviar = (cambios) => llamar("POST", "/contacto", { ...MENSAJE, ...cambios });
  const admin = async (metodo, ruta) => llamar(metodo, `/admin${ruta}`, undefined, await autorizar(prisma, "ADMINISTRADOR"));

  test("se guarda, el administrador lo ve y lo marca atendido una vez", async () => {
    assert.equal((await enviar()).status, 201);
    const [m] = (await admin("GET", "/contacto")).datos.mensajes;
    assert.equal(m.telefono, "7471234567");
    assert.equal(m.correo, null);
    assert.equal(m.motivo, "NEGOCIO");
    assert.equal((await admin("POST", `/contacto/${m.id}/atender`)).status, 200);
    assert.equal((await admin("POST", `/contacto/${m.id}/atender`)).status, 409);
    assert.equal((await admin("POST", "/contacto/9999/atender")).status, 404);
    assert.equal((await admin("GET", "/contacto")).datos.mensajes.length, 0);
    assert.equal((await admin("GET", "/contacto?estado=ATENDIDO")).datos.mensajes.length, 1);
    assert.equal((await admin("GET", "/contacto?estado=otro")).status, 400);
    const auditoria = JSON.stringify(await prisma.auditoria.findMany({ where: { entidad: "MensajeContacto" } }));
    assert.ok(auditoria.includes("ATENDIDO") && !auditoria.includes("Xóchitl") && !auditoria.includes("7471234567"));
  });

  test("rechaza lo inválido y dice en qué campo", async () => {
    for (const [cambios, campo] of [
      [{ nombre: " " }, "nombre"], [{ telefono: "123" }, "telefono"], [{ correo: "sin-arroba" }, "correo"], [{ telefono: "" }, "telefono"],
      [{ motivo: "VENTA" }, "motivo"], [{ mensaje: "" }, "mensaje"], [{ mensaje: "a".repeat(1001) }, "mensaje"],
    ]) {
      const { status, datos } = await enviar(cambios);
      assert.equal(status, 400, campo);
      assert.equal(datos.campo, campo);
    }
    assert.equal(await prisma.mensajeContacto.count(), 0);
  });

  test("lo que llena un programa no se guarda", async () => {
    assert.equal((await enviar({ sitio: "http://spam" })).status, 201);
    assert.equal(await prisma.mensajeContacto.count(), 0);
  });

  test("cinco por hora desde la misma conexión, sin contar los inválidos", async () => {
    await enviar({ nombre: "" });
    for (let i = 0; i < 5; i++) assert.equal((await enviar()).status, 201);
    assert.equal((await enviar()).status, 429);
    ahora = new Date(ahora.getTime() + 61 * 60 * 1000);
    assert.equal((await enviar()).status, 201);
  });

  test("solo el administrador los lee", async () => {
    const { repartidor } = await crearPedidoEjemplo(prisma);
    assert.equal((await llamar("GET", "/admin/contacto")).status, 401);
    const ajeno = await llamar("GET", "/admin/contacto", undefined, await autorizar(prisma, "REPARTIDOR", repartidor.id));
    assert.ok([401, 403].includes(ajeno.status));
  });

  test("los atendidos se borran a los 90 días; los pendientes se quedan", async () => {
    await enviar();
    await enviar({ nombre: "Pendiente" });
    const [m] = (await admin("GET", "/contacto")).datos.mensajes;
    await admin("POST", `/contacto/${m.id}/atender`);
    await limpiar(prisma, new Date(ahora.getTime() + 89 * DIA_MS));
    assert.equal(await prisma.mensajeContacto.count(), 2);
    await limpiar(prisma, new Date(ahora.getTime() + 91 * DIA_MS));
    assert.deepEqual((await prisma.mensajeContacto.findMany()).map((x) => x.nombre), ["Pendiente"]);
  });
});
