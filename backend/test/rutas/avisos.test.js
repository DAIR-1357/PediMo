// Registro del teléfono en la app y a quién se avisa cuando un negocio registra un pedido. Nunca se llama a Firebase.

const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { sembrar } = require("../ayudantes/reglas");
const { crearApp } = require("../../src/app");
const { avisarPedidoNuevo } = require("../../src/avisos/pedidoNuevo");
const { ErrorAviso } = require("../../src/avisos/firebase");
const { leerIne } = require("../../src/ine");
const { crearSesion } = require("../../src/sesiones");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedido } = require("../ayudantes/baseDatos");

const AHORA = new Date("2026-12-04T18:00:00Z");
const DESPUES = new Date(AHORA.getTime() + 3_600_000);
const ANTES = new Date(AHORA.getTime() - 1);

describe("avisos de pedido nuevo", () => {
  let prisma;
  let servidor;
  let base;
  let restaurante;
  let producto;
  let enviar;
  let numero;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma);
    servidor = crearApp(prisma, { ahora: () => AHORA, enviarAviso: (aviso) => enviar(aviso) }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    await limpiarTablas(prisma);
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    await limpiarTablas(prisma);
    numero = 0;
    restaurante = await prisma.restaurante.create({ data: { nombre: "Fonda Lupita", direccion: "Centro 1", contacto: "555-0001" } });
    producto = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Comida", precio: "300.00" } });
  });

  /** Repartidor que sí recibe avisos, salvo por lo que cambien los datos. */
  async function crearRepartidor(tokenPush, { origen = "APP", sesionDesde = AHORA, activos = 0, ...datos } = {}) {
    numero += 1;
    const repartidor = await prisma.repartidor.create({
      data: { nombre: `R${numero}`, telefono: `555-${numero}`, disponibleHasta: DESPUES, ...leerIne(`PRUEBA${String(numero).padStart(12, "0")}`), ...datos },
    });
    const credencial = await prisma.credencial.create({ data: { rol: "REPARTIDOR", repartidorId: repartidor.id, secretoHash: "x" } });
    const { token } = await crearSesion(prisma, credencial, sesionDesde, origen);
    await prisma.sesion.updateMany({ where: { credencialId: credencial.id }, data: { tokenPush } });
    for (let i = 0; i < activos; i += 1) {
      await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: i === 0 ? "ASIGNADO" : "RECOGIDO" });
    }
    return { token, credencial };
  }

  async function registrarPush(token, cuerpo) {
    const r = await fetch(`${base}/repartidor/push`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(cuerpo),
    });
    return r.status;
  }
  const tokensGuardados = async () => (await prisma.sesion.findMany({ orderBy: { id: "asc" } })).map((s) => s.tokenPush);

  async function registrarPedido(idRegistro = "reg-1") {
    const r = await fetch(`${base}/restaurante/pedidos`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await autorizar(prisma, "RESTAURANTE", restaurante.id)) },
      body: JSON.stringify({
        idRegistro, dia: "2026-12-04", distanciaKm: "2.00", productos: [{ productoId: producto.id, cantidad: 1 }],
        clienteNombre: "Cliente Secreto", clienteTelefono: "7475550003", clienteDireccion: "Calle Secreta 2",
      }),
    });
    return r.status;
  }

  test("POST /push guarda el teléfono en su sesión; si cambia de cuenta, la anterior lo pierde", async () => {
    const a = await crearRepartidor(null);
    const b = await crearRepartidor(null);
    assert.equal(await registrarPush(a.token, { token: "abc:DEF_1-2" }), 200);
    assert.equal(await registrarPush(a.token, { token: "abc:DEF_1-2" }), 200); // repetirlo no es error
    assert.deepEqual(await tokensGuardados(), ["abc:DEF_1-2", null]);
    assert.equal(await registrarPush(b.token, { token: "abc:DEF_1-2" }), 200);
    assert.deepEqual(await tokensGuardados(), [null, "abc:DEF_1-2"]);
  });

  test("POST /push: 401 sin sesión, 403 desde la web y 400 con un valor inválido", async () => {
    const app = await crearRepartidor(null);
    const web = await crearRepartidor(null, { origen: "WEB" });
    assert.equal(await registrarPush(null, { token: "abc" }), 401);
    assert.equal(await registrarPush(web.token, { token: "abc" }), 403);
    for (const token of [undefined, null, "", 5, "con espacio", "x".repeat(4097)]) assert.equal(await registrarPush(app.token, { token }), 400);
    assert.deepEqual(await tokensGuardados(), [null, null]);
  });

  test("solo avisa a quien puede tomar el pedido, sin datos del cliente, y una vez por pedido", async () => {
    await crearRepartidor("libre");
    await crearRepartidor("con-uno", { activos: 1, capitalMaximo: "600.00" });
    await crearRepartidor("con-dos", { activos: 2, capitalMaximo: "900.00" });
    await crearRepartidor("sin-capital", { activos: 1 }); // lleva $300 de sus $500
    await crearRepartidor("no-disponible", { disponibleHasta: null });
    await crearRepartidor("ya-vencio", { disponibleHasta: ANTES });
    await crearRepartidor("suspendido", { estado: "SUSPENDIDO" });
    await crearRepartidor("sin-perfil", { perfilPendiente: true });
    await crearRepartidor("sesion-vencida", { sesionDesde: new Date("2026-10-01") });
    await crearRepartidor(null);

    const avisos = [];
    const completos = new Promise((resolve) => {
      enviar = async (aviso) => avisos.push(aviso) === 2 && resolve();
    });
    assert.equal(await registrarPedido(), 201);
    await completos;
    assert.equal(await registrarPedido(), 200); // el reintento no avisa otra vez
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(avisos.map((a) => a.tokenPush).sort(), ["con-uno", "libre"]);
    assert.deepEqual([avisos[0].titulo, avisos[0].texto], ["Pedido nuevo", "Fonda Lupita. Ganas $27.00"]);
    assert.doesNotMatch(JSON.stringify(avisos), /Secret|7475550003/);
  });

  test("si el envío falla, el pedido queda guardado; solo se olvida el teléfono que ya no tiene la app", async () => {
    await crearRepartidor("sin-app");
    await crearRepartidor("sin-red");
    enviar = async () => { throw new ErrorAviso("Firebase 503"); };
    const original = console.error;
    console.error = () => {};
    try {
      assert.equal(await registrarPedido(), 201);
      await new Promise((r) => setTimeout(r, 200));
    } finally {
      console.error = original;
    }
    const pedido = await prisma.pedido.findFirst();
    assert.equal(pedido.estado, "PENDIENTE");

    const errores = [];
    await avisarPedidoNuevo(
      prisma,
      async ({ tokenPush }) => { throw new ErrorAviso(tokenPush === "sin-app" ? "Firebase 404" : "Sin respuesta de Google", tokenPush === "sin-app"); },
      { pedido, negocio: "Fonda Lupita", ahora: AHORA, registrarError: (e) => errores.push(e) }
    );
    assert.deepEqual(await prisma.sesion.count({ where: { tokenPush: "sin-app" } }), 0);
    assert.deepEqual(await prisma.sesion.count({ where: { tokenPush: "sin-red" } }), 1);
    assert.deepEqual(errores, [`Aviso del pedido ${pedido.id}: Sin respuesta de Google`]);
  });

  test("el negocio también registra su teléfono con su sesión de la app", async () => {
    const credencial = await prisma.credencial.create({ data: { rol: "RESTAURANTE", restauranteId: restaurante.id, secretoHash: "x" } });
    const { token } = await crearSesion(prisma, credencial, AHORA, "APP");
    const registrar = async (cuerpo) =>
      (await fetch(`${base}/restaurante/push`, {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(cuerpo),
      })).status;
    assert.equal(await registrar({ token: "negocio:1" }), 200);
    assert.equal(await registrar({ token: "con espacio" }), 400);
    assert.deepEqual(await tokensGuardados(), ["negocio:1"]);
  });

  test("al cerrar la sesión, el teléfono deja de recibir avisos", async () => {
    const { token } = await crearRepartidor("libre");
    await fetch(`${base}/sesion`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    assert.equal(await prisma.sesion.count({ where: { tokenPush: "libre" } }), 0);
  });
});
