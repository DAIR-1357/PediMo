// Con PEDIMO_SOLO_APP=si, los pedidos nuevos solo se ven y se toman con una sesión iniciada en la app.

const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { ERROR_SOLO_APP } = require("../../src/middleware/exigirApp");
const { hashSecreto } = require("../../src/secretos");
const { crearClientePrueba, verificarBase, limpiarTablas, crearPedidoEjemplo, crearPedido } = require("../ayudantes/baseDatos");

const CORREO = "ana@correo.com";
const PIN = "048213";

describe("solo la app toma pedidos", () => {
  let prisma;
  const servidores = [];
  let soloApp;
  let abierto;
  let repartidor;
  let restaurante;
  let pedido;

  async function levantar(aplicacion) {
    const servidor = crearApp(prisma, { aplicacion }).listen(0);
    servidores.push(servidor);
    await new Promise((r) => servidor.once("listening", r));
    return `http://127.0.0.1:${servidor.address().port}/api`;
  }

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    soloApp = await levantar({ soloApp: true, versionMinima: 3, problema: null });
    abierto = await levantar(undefined);
  });
  after(async () => {
    for (const s of servidores) await new Promise((r) => s.close(r));
    await limpiarTablas(prisma);
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    await limpiarTablas(prisma);
    ({ repartidor, restaurante, pedido } = await crearPedidoEjemplo(prisma));
    await prisma.credencial.create({
      data: { rol: "REPARTIDOR", repartidorId: repartidor.id, correo: CORREO, secretoHash: await hashSecreto(PIN) },
    });
  });

  async function llamar(base, metodo, ruta, { token, cuerpo } = {}) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: cuerpo && JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  async function entrar(datos) {
    const r = await llamar(soloApp, "POST", "/sesion", { cuerpo: { correo: CORREO, secreto: PIN, ...datos } });
    assert.equal(r.status, 200);
    return r.datos.token;
  }

  test("la web no ve, no toma ni se activa, pero termina lo que tiene y puede desactivarse", async () => {
    const asignado = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "ASIGNADO" });
    for (const token of [await entrar({}), await entrar({ origen: "WEB" })]) {
      for (const [metodo, ruta, cuerpo] of [
        ["GET", "/repartidor/pedidos/disponibles"],
        ["POST", `/repartidor/pedidos/${pedido.id}/tomar`, {}],
        ["POST", "/repartidor/disponibilidad", { disponible: true }],
      ]) {
        const r = await llamar(soloApp, metodo, ruta, { token, cuerpo });
        assert.deepEqual([r.status, r.datos.error], [403, ERROR_SOLO_APP], ruta);
      }
    }
    assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).estado, "PENDIENTE");

    const token = await entrar({});
    assert.equal((await llamar(soloApp, "GET", "/repartidor/pedidos", { token })).datos.pedidos.length, 1);
    const cambios = [{ idCambio: "w-1", pedidoId: asignado.id, a: "RECOGIDO", horaTelefono: new Date().toISOString() }];
    assert.equal((await llamar(soloApp, "POST", "/repartidor/sincronizar", { token, cuerpo: { cambios } })).status, 200);
    assert.equal((await prisma.pedido.findUnique({ where: { id: asignado.id } })).estado, "RECOGIDO");
    assert.equal((await llamar(soloApp, "GET", "/repartidor/cierre?dia=2026-11-25", { token })).status, 200);
    const apagar = await llamar(soloApp, "POST", "/repartidor/disponibilidad", { token, cuerpo: { disponible: false } });
    assert.deepEqual([apagar.status, apagar.datos.disponibleHasta], [200, null]);
  });

  test("la app ve, se activa y toma; también al renovar una sesión vencida", async () => {
    const renovar = { telefono: undefined, rol: "REPARTIDOR", id: repartidor.id, origen: "APP" };
    for (const token of [await entrar({ origen: "APP" }), await entrar(renovar)]) {
      assert.equal((await llamar(soloApp, "GET", "/repartidor/pedidos/disponibles", { token })).status, 200);
      assert.equal((await llamar(soloApp, "POST", "/repartidor/disponibilidad", { token, cuerpo: { disponible: true } })).status, 200);
    }
    const token = await entrar({ origen: "APP" });
    assert.equal((await llamar(soloApp, "POST", `/repartidor/pedidos/${pedido.id}/tomar`, { token, cuerpo: {} })).status, 200);
  });

  test("apagado, la web toma pedidos como antes", async () => {
    const token = await entrar({});
    assert.equal((await llamar(abierto, "POST", `/repartidor/pedidos/${pedido.id}/tomar`, { token, cuerpo: {} })).status, 200);
  });

  test("400 con un origen desconocido, y no abre sesión", async () => {
    for (const origen of ["IOS", "app", null, 1]) {
      const r = await llamar(soloApp, "POST", "/sesion", { cuerpo: { correo: CORREO, secreto: PIN, origen } });
      assert.equal(r.status, 400);
    }
    assert.equal(await prisma.sesion.count(), 0);
  });

  test("GET /api/app dice si la web está limitada y la versión mínima, sin sesión", async () => {
    assert.deepEqual((await llamar(soloApp, "GET", "/app")).datos, { ok: true, soloApp: true, versionMinima: 3, registroAbierto: false, correoAbierto: false, googleClienteId: null });
    assert.deepEqual((await llamar(abierto, "GET", "/app")).datos, { ok: true, soloApp: false, versionMinima: 1, registroAbierto: false, correoAbierto: false, googleClienteId: null });
  });
});
