// Pausar la tienda y fechas especiales, desde la pantalla del negocio hasta lo que ve el cliente.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar } = require("../ayudantes/baseDatos");

const mx = (hora, dia = "2026-12-14") => new Date(`${dia}T${hora}:00-06:00`); // lunes

describe("pausa y fechas especiales en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let reloj;
  let negocio;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    servidor = crearApp(prisma, { ahora: () => reloj }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    await limpiarTablas(prisma);
    reloj = mx("10:00");
    negocio = await prisma.restaurante.create({
      data: {
        nombre: "Fonda", direccion: "Centro 1", contacto: "7471110000", latitud: "17.666000", longitud: "-99.380000",
        recibePedidosApp: true, abierto: true, horario: { 1: [["09:00", "20:00"]], 2: [["09:00", "20:00"]] },
      },
    });
  });

  async function editar(cambios) {
    const r = await fetch(`${base}/restaurante/tienda`, {
      method: "PATCH",
      headers: { ...(await autorizar(prisma, "RESTAURANTE", negocio.id)), "Content-Type": "application/json" },
      body: JSON.stringify(cambios),
    });
    return { status: r.status, datos: await r.json() };
  }
  const enCatalogo = async () => (await (await fetch(`${base}/catalogo/negocios/${negocio.id}`)).json()).negocio;

  test("pausar 30 minutos: el catálogo dice a qué hora abre, y se abre sola", async () => {
    const { status, datos } = await editar({ pausa: 30 });
    assert.equal(status, 200, JSON.stringify(datos));
    assert.deepEqual([datos.tienda.abierto, datos.tienda.abiertoAhora, datos.tienda.pausadoHasta], [true, false, mx("10:30").toISOString()]);
    const n = await enCatalogo();
    assert.deepEqual([n.abierto, n.abre], [false, { dia: "lunes", hora: "10:30", hoy: true }]);
    reloj = mx("10:30");
    assert.equal((await enCatalogo()).abierto, true);
  });

  test("la pausa termina antes si lo pide o si abre; cerrada no se pausa", async () => {
    await editar({ pausa: "HOY" });
    assert.deepEqual((await enCatalogo()).abre, { dia: "martes", hora: "09:00", hoy: false });
    reloj = mx("11:00");
    const { tienda } = (await editar({ pausa: null })).datos;
    assert.deepEqual([tienda.abiertoAhora, tienda.pausadoHasta], [true, null]);
    // Queda la hora en que terminó: los programados que llegaron en la pausa cuentan su plazo desde ahí.
    assert.deepEqual((await prisma.restaurante.findUnique({ where: { id: negocio.id } })).pausadoHasta, reloj);

    await editar({ pausa: 60 });
    await editar({ abierto: false });
    assert.equal((await editar({ pausa: 15 })).status, 409);
    assert.equal((await editar({ abierto: true })).datos.tienda.abiertoAhora, true);
    for (const mal of [{ pausa: 20 }, { pausa: "SIEMPRE" }, { pausa: 15, abierto: true }]) assert.equal((await editar(mal)).status, 400, JSON.stringify(mal));
  });

  test("una fecha especial cierra ese día, queda en auditoría y se puede quitar", async () => {
    const { tienda } = (await editar({ fechasEspeciales: { "2026-12-14": [], "2026-12-15": [["10:00", "12:00"]] } })).datos;
    assert.equal(tienda.abiertoAhora, false);
    assert.deepEqual((await enCatalogo()).abre, { dia: "martes", hora: "10:00", hoy: false });
    const [registro] = await prisma.auditoria.findMany({ where: { accion: "TIENDA" } });
    assert.deepEqual(registro.valorNuevo, { fechasEspeciales: { "2026-12-14": [], "2026-12-15": [["10:00", "12:00"]] } });

    assert.equal((await editar({ fechasEspeciales: null })).datos.tienda.abiertoAhora, true);
    assert.equal((await editar({ horario: null })).datos.tienda.horario, null);
    assert.equal((await editar({ fechasEspeciales: { "2026-13-01": [] } })).status, 400);
  });
});
