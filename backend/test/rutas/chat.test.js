// Chat entre el cliente de la app y el repartidor que lleva su pedido.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { leerIne } = require("../../src/ine");
const { limpiar } = require("../../src/limpieza");
const { aplicarCambio } = require("../../src/sincronizacion");
const { crearTiempoReal } = require("../../src/tiempoReal");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, crearPedido, CLAVE_PRUEBA } = require("../ayudantes/baseDatos");

const DIA_MS = 24 * 60 * 60 * 1000;

describe("chat del pedido en pedimo_test", () => {
  let prisma, servidor, base, restaurante, repartidor, pedido, ana, reloj, avisos, enVivo;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    const tiempoReal = { ...crearTiempoReal(), avisarChat: ({ id, repartidorId }) => enVivo.push([id, repartidorId]) };
    servidor = crearApp(prisma, { ahora: () => reloj, tiempoReal, enviarAviso: async (a) => avisos.push(a) }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });

  beforeEach(async () => {
    reloj = new Date("2026-12-14T18:00:00Z");
    avisos = [];
    enVivo = [];
    await limpiarTablas(prisma);
    await prisma.credencial.deleteMany({ where: { rol: "ADMINISTRADOR" } });
    ({ restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: "ASIGNADO", asignado: true }));
    ana = await prisma.cliente.create({ data: { nombre: "Ana", telefono: "7471112233" } });
    await prisma.pedido.update({ where: { id: pedido.id }, data: { origen: "APP", clienteId: ana.id, destinoLatitud: "17.676", destinoLongitud: "-99.38" } });
  });

  async function llamar(ruta, { rol, id, cuerpo } = {}) {
    const r = await fetch(base + ruta, {
      method: cuerpo === undefined ? "GET" : "POST",
      headers: { ...(rol ? await autorizar(prisma, rol, id) : {}), "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, ...(await r.json()) };
  }
  const deCliente = (sub = "", cuerpo, id = ana.id) => llamar(`/cliente/cuenta/pedidos/${pedido.id}/chat${sub}`, { rol: "CLIENTE", id, cuerpo });
  const deRepartidor = (sub = "", cuerpo, id = repartidor.id) => llamar(`/repartidor/pedidos/${pedido.id}/chat${sub}`, { rol: "REPARTIDOR", id, cuerpo });
  const comoAdmin = (ruta) => llamar(`/admin${ruta}`, { rol: "ADMINISTRADOR" });
  const msj = (texto, idRegistro = texto) => ({ texto, idRegistro });
  const textos = ({ mensajes }) => mensajes.map((m) => [m.autor, m.texto, m.leido]);

  const cambiar = (estadoNuevo, datos = {}) =>
    prisma.$transaction((tx) =>
      aplicarCambio(tx, { idCambio: `${estadoNuevo}-${pedido.id}`, pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo, creadoEnCliente: reloj, ...datos }, reloj)
    );
  const crearOtro = () =>
    prisma.repartidor.create({ data: { nombre: "Beto", telefono: "7475550199", disponibleHasta: new Date(reloj.getTime() + DIA_MS), ...leerIne("PRUEBA000000000099") } });

  async function ponerTelefono(dueno, tokenPush) {
    await prisma.sesion.updateMany({ where: { credencial: dueno }, data: { origen: "APP", tokenPush } });
  }
  async function esperarAvisos(cuantos) {
    for (let i = 0; i < 50 && avisos.length < cuantos; i++) await new Promise((r) => setTimeout(r, 20));
    assert.equal(avisos.length, cuantos);
  }

  test("se escriben los dos, se marca lo leído y el aviso no lleva el texto", async () => {
    await deCliente();
    await deRepartidor();
    await ponerTelefono({ clienteId: ana.id }, "tel-ana");
    await ponerTelefono({ repartidorId: repartidor.id }, "tel-repartidor");

    const enviado = await deCliente("", msj("Es la puerta azul"));
    assert.deepEqual([enviado.status, enviado.mensaje.autor, enviado.mensaje.leido], [201, "CLIENTE", false]);
    const { pedidos } = await llamar("/repartidor/pedidos", { rol: "REPARTIDOR", id: repartidor.id });
    assert.equal(pedidos[0].mensajesSinLeer, 1);
    assert.equal((await deRepartidor("", msj("Voy para allá"))).status, 201);
    await esperarAvisos(2);
    assert.deepEqual(
      avisos.map((a) => [a.tokenPush, a.titulo, a.etiqueta, a.ruta]).sort(),
      [
        ["tel-ana", "Tienes un mensaje", `chat-${pedido.id}`, `#/c/pedido/${pedido.id}`],
        ["tel-repartidor", "Tienes un mensaje", `chat-${pedido.id}`, `#/pedidos/${pedido.id}`],
      ]
    );
    assert.doesNotMatch(JSON.stringify(avisos), /azul|allá/);

    // Solo marca lo del otro, y solo hasta lo que vio.
    const segundo = await deCliente("", msj("No tengo timbre"));
    assert.equal((await deRepartidor("/leido", { hasta: enviado.mensaje.id })).status, 200);
    assert.deepEqual(textos(await deCliente()), [
      ["CLIENTE", "Es la puerta azul", true],
      ["REPARTIDOR", "Voy para allá", false],
      ["CLIENTE", "No tengo timbre", false],
    ]);
    const antes = enVivo.length;
    await deRepartidor("/leido", { hasta: enviado.mensaje.id }); // ya estaba leído: no avisa otra vez
    assert.equal(enVivo.length, antes);
    await deRepartidor("/leido", { hasta: segundo.mensaje.id });
    assert.deepEqual(enVivo.at(-1), [pedido.id, repartidor.id]);
    assert.equal((await deRepartidor("/leido", { hasta: "todos" })).status, 400);
  });

  test("un reintento no duplica, y rechaza lo vacío, lo muy largo y la clave de entrega", async () => {
    assert.equal((await deCliente("", msj("Hola", "a"))).status, 201);
    const repetido = await deCliente("", msj("Hola", "a"));
    assert.deepEqual([repetido.status, repetido.repetido, await prisma.mensajeChat.count()], [200, true, 1]);
    assert.equal((await deRepartidor("", msj("Hola", "a"))).status, 409); // ese id es de otro mensaje
    assert.equal((await deCliente("", msj("   ", "b"))).status, 400);
    assert.equal((await deCliente("", msj("x".repeat(501), "b"))).status, 400);
    assert.equal((await deCliente("", msj("x".repeat(500), "b"))).status, 201);

    await prisma.pedido.update({ where: { id: pedido.id }, data: { claveEntrega: "0482" } });
    const conClave = await deCliente("", msj("La clave es 0482.", "c"));
    assert.deepEqual([conClave.status, /clave de entrega/.test(conClave.error)], [400, true]);
    assert.equal((await deCliente("", msj("Casa 10482", "c"))).status, 201);
    // Al repartidor no se le dice nada: si no, podría probar claves aquí.
    assert.equal((await deRepartidor("", msj("¿Es 0482?", "d"))).status, 201);

    await prisma.mensajeChat.createMany({
      data: Array.from({ length: 196 }, (_, i) => ({ idRegistro: `n${i}`, pedidoId: pedido.id, repartidorId: repartidor.id, autor: "CLIENTE", texto: "x" })),
    });
    assert.equal((await deCliente("", msj("Último", "e"))).status, 429);
  });

  test("solo los del pedido, solo de la app y solo mientras lo lleva", async () => {
    const beto = await prisma.cliente.create({ data: { nombre: "Beto", telefono: "7471112244" } });
    const otro = await crearOtro();
    for (const r of [await deCliente("", undefined, beto.id), await deCliente("", msj("Hola"), beto.id), await deRepartidor("", undefined, otro.id), await deRepartidor("", msj("Hola"), otro.id)]) {
      assert.equal(r.status, 404);
    }
    assert.equal((await llamar(`/cliente/cuenta/pedidos/${pedido.id}/chat`)).status, 401);

    const delNegocio = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "ASIGNADO" });
    assert.equal((await llamar(`/repartidor/pedidos/${delNegocio.id}/chat`, { rol: "REPARTIDOR", id: repartidor.id })).status, 404);

    await cambiar("RECOGIDO");
    assert.equal((await deCliente("", msj("Ya casi"))).status, 201);
    assert.equal((await cambiar("ENTREGADO", { claveEntrega: CLAVE_PRUEBA })).resultado, "APLICADO");
    for (const r of [await deCliente(), await deCliente("", msj("Gracias")), await deRepartidor("", msj("Gracias"))]) assert.equal(r.status, 409);
  });

  test("si el repartidor suelta el pedido, el siguiente no lee lo anterior", async () => {
    await deCliente("", msj("Secreto para el primero", "a"));
    assert.equal((await cambiar("PENDIENTE", { motivoCancelacion: "Se ponchó la llanta" })).resultado, "APLICADO");
    assert.equal((await deRepartidor()).status, 404); // quien lo soltó ya no entra
    assert.equal((await deCliente("", msj("¿Hay alguien?", "b"))).status, 409);

    const beto = await crearOtro();
    await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: "ASIGNADO", repartidorId: beto.id } });
    assert.deepEqual((await deRepartidor("", undefined, beto.id)).mensajes, []);
    const { pedidos } = await llamar("/repartidor/pedidos", { rol: "REPARTIDOR", id: beto.id });
    assert.equal(pedidos[0].mensajesSinLeer, 0);
    assert.deepEqual((await deCliente()).mensajes, []);
    // Un reintento de lo que era para el primero no le llega al segundo.
    assert.equal((await deCliente("", msj("Secreto para el primero", "a"))).status, 409);
    await deCliente("", msj("Hola Beto", "c"));
    assert.deepEqual(textos(await deRepartidor("", undefined, beto.id)), [["CLIENTE", "Hola Beto", false]]);
  });

  test("el administrador lo lee solo si hay un reporte, queda registrado, y se borra a los 30 días", async () => {
    await deCliente("", msj("¿Dónde vienes?"));
    assert.equal((await comoAdmin(`/pedidos/${pedido.id}/chat`)).status, 403);
    assert.equal((await comoAdmin("/pedidos/999999/chat")).status, 404);
    assert.equal((await llamar(`/admin/pedidos/${pedido.id}/chat`, { rol: "REPARTIDOR", id: repartidor.id })).status, 403);

    await prisma.reporteSoporte.create({ data: { idRegistro: "r", categoria: "NO_LLEGO", descripcion: "Nada", clienteId: ana.id, pedidoId: pedido.id } });
    assert.equal((await comoAdmin("/soporte")).reportes[0].tieneChat, true);
    const { mensajes } = await comoAdmin(`/pedidos/${pedido.id}/chat`);
    assert.deepEqual(mensajes.map((m) => [m.autor, m.texto, m.repartidor]), [["CLIENTE", "¿Dónde vienes?", repartidor.nombre]]);
    const registro = await prisma.auditoria.findFirst({ where: { accion: "CHAT CONSULTADO" } });
    assert.deepEqual([registro.entidadId, registro.valorNuevo], [String(pedido.id), { mensajes: 1 }]);

    await limpiar(prisma, new Date(reloj.getTime() + 30 * DIA_MS - 1));
    assert.equal(await prisma.mensajeChat.count(), 1);
    await limpiar(prisma, new Date(reloj.getTime() + 30 * DIA_MS));
    assert.equal(await prisma.mensajeChat.count(), 0);
  });
});
