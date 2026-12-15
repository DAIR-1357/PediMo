// "Pedido listo" en los envíos y código entre el negocio y el repartidor.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo } = require("../ayudantes/baseDatos");

describe("pedido listo y código de recogida en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let restaurante;
  let repartidor;
  let pedido;
  const enviados = [];

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    servidor = crearApp(prisma, { enviarAviso: async (a) => enviados.push(a) }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    await limpiarTablas(prisma);
    await sembrar(prisma);
    ({ restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma));
    await autorizar(prisma, "REPARTIDOR", repartidor.id);
    await prisma.sesion.updateMany({ where: { credencial: { repartidorId: repartidor.id } }, data: { origen: "APP", tokenPush: "tel-repartidor" } });
    enviados.length = 0;
  });

  async function llamar(rol, id, metodo, ruta, cuerpo) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(await autorizar(prisma, rol, id)), "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, datos: JSON.parse(texto), texto };
  }
  const negocio = (metodo, ruta, cuerpo) => llamar("RESTAURANTE", restaurante.id, metodo, `/restaurante/pedidos/${pedido.id}${ruta}`, cuerpo);
  const reparto = (metodo, ruta, cuerpo) => llamar("REPARTIDOR", repartidor.id, metodo, `/repartidor${ruta}`, cuerpo);
  const tomar = async () => {
    const r = await reparto("POST", `/pedidos/${pedido.id}/tomar`, {});
    assert.equal(r.status, 200, r.texto);
    return r.datos.pedido;
  };
  const cambiar = (idCambio, a, extra = {}) =>
    reparto("POST", "/sincronizar", { cambios: [{ idCambio, pedidoId: pedido.id, a, horaTelefono: new Date().toISOString(), ...extra }] });
  const esperarAvisos = async () => { await new Promise((r) => setTimeout(r, 80)); return enviados.map((a) => [a.titulo, a.ruta, a.tokenPush]); };

  test("con repartidor: le avisa una vez, y lo ve en su pedido", async () => {
    await tomar();
    enviados.length = 0;
    const r = await negocio("POST", "/listo", {});
    assert.equal(r.status, 200, r.texto);
    assert.ok(r.datos.pedido.listoEn);
    assert.equal(r.datos.pedido.noRecogidoDesde, null, "eso es solo de los que recoge el cliente");
    assert.equal((await negocio("POST", "/listo", {})).datos.repetido, true);
    assert.deepEqual(await esperarAvisos(), [[`El pedido ${pedido.id} ya está listo`, `#/pedidos/${pedido.id}`, "tel-repartidor"]]);
    assert.ok((await reparto("GET", "/pedidos")).datos.pedidos[0].listoEn);
  });

  test("sin repartidor: se ve en la lista de disponibles; ya recogido o terminado, no se puede", async () => {
    assert.equal((await negocio("POST", "/listo", {})).status, 200);
    assert.ok((await reparto("GET", "/pedidos/disponibles")).datos.pedidos[0].listoEn);
    for (const [estado, error] of [["RECOGIDO", /ya lo recogió/], ["CANCELADO", /ya terminó/]]) {
      await prisma.pedido.update({ where: { id: pedido.id }, data: { listoEn: null, repartidorId: repartidor.id, estado } });
      const r = await negocio("POST", "/listo", {});
      assert.equal(r.status, 409);
      assert.match(r.datos.error, error);
    }
  });

  test("código: el mismo para los dos, solo hasta recoger, y otro si lo toma de nuevo", async () => {
    const { codigoRecogida } = await tomar();
    assert.match(codigoRecogida, /^[A-Z]\d{2}$/);
    assert.deepEqual((await negocio("GET", "")).datos.pedido.repartidor, { nombre: repartidor.nombre, codigo: codigoRecogida });

    await prisma.pedido.update({ where: { id: pedido.id }, data: { codigoRecogida: "Z00" } }); // Z no la usa el generador
    await cambiar("c-1", "PENDIENTE", { motivo: "Se ponchó la llanta" });
    assert.equal((await negocio("GET", "")).datos.pedido.repartidor, null);
    assert.notEqual((await tomar()).codigoRecogida, "Z00");

    const { datos } = await cambiar("c-2", "RECOGIDO");
    assert.equal(datos.resultados[0].pedido.codigoRecogida, null);
    assert.equal((await negocio("GET", "")).datos.pedido.repartidor, null);
  });
});
