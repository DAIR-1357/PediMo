// Ganancias por semana y cuenta bancaria del repartidor.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, crearPedido } = require("../ayudantes/baseDatos");

const CLABE = "032180000118359719";

describe("ganancias y CLABE en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ahora;
  let restaurante;
  let repartidor;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    servidor = crearApp(prisma, { ahora: () => ahora }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    ahora = new Date("2026-12-16T18:00:00Z"); // miércoles
    await limpiarTablas(prisma);
    ({ restaurante, repartidor } = await crearPedidoEjemplo(prisma));
  });

  async function llamar(rol, id, metodo, ruta, cuerpo) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(await autorizar(prisma, rol, id)), "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  const reparto = (metodo, ruta, cuerpo) => llamar("REPARTIDOR", repartidor.id, metodo, `/repartidor${ruta}`, cuerpo);
  const admin = (ruta) => llamar("ADMINISTRADOR", undefined, "GET", `/admin${ruta}`);
  const entregado = (dia) => crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "ENTREGADO", dia });

  test("la semana coincide con los cierres de sus días y no lleva datos del cliente", async () => {
    await entregado("2026-12-13"); // domingo: otra semana
    await entregado("2026-12-14");
    await entregado("2026-12-16");
    await entregado("2026-12-16");
    const { datos } = await reparto("GET", "/ganancias");
    assert.deepEqual([datos.desde, datos.hasta, datos.actual, datos.total.pedidos, datos.total.totalCentavos], ["2026-12-14", "2026-12-20", true, 3, 8100]);
    assert.equal(datos.dias.length, 7);
    let suma = 0;
    for (const { dia, totalCentavos } of datos.dias) {
      const { ganancias } = (await reparto("GET", `/cierre?dia=${dia}`)).datos;
      assert.equal(ganancias.centavos, totalCentavos, dia);
      suma += ganancias.centavos;
    }
    assert.equal(suma, datos.total.totalCentavos);
    assert.equal(/Cliente Prueba|Calle 2|7475550003/.test(JSON.stringify(datos)), false);

    const anterior = (await reparto("GET", "/ganancias?semana=2026-12-10")).datos;
    assert.deepEqual([anterior.desde, anterior.actual, anterior.total.totalCentavos], ["2026-12-07", false, 2700]);
    assert.equal((await reparto("GET", "/ganancias?semana=2026-12-21")).status, 400);
    assert.equal((await reparto("GET", "/ganancias?semana=ayer")).status, 400);
  });

  test("CLABE: él solo ve 4 dígitos, el administrador la ve completa y sabe si es reciente", async () => {
    assert.equal((await reparto("GET", "/clabe")).datos.cuenta, null);
    const datos = { clabe: CLABE, banco: "Banco Prueba", titular: "Repartidor Prueba" };
    assert.equal((await reparto("POST", "/clabe", { ...datos, clabe: "032180000118359718" })).status, 400);
    assert.equal((await reparto("POST", "/clabe", { ...datos, titular: "" })).status, 400);
    const guardada = await reparto("POST", "/clabe", datos);
    assert.equal(guardada.datos.cuenta.terminacion, "9719");
    assert.equal(JSON.stringify(guardada.datos).includes(CLABE), false);

    const cuenta = async () => (await admin(`/repartidores/${repartidor.id}/cuenta`)).datos.repartidor.cuentaBancaria;
    assert.deepEqual(await cuenta(), { clabe: CLABE, banco: "Banco Prueba", titular: "Repartidor Prueba", reciente: true });
    ahora = new Date(ahora.getTime() + 7 * 24 * 3600_000);
    assert.equal((await cuenta()).reciente, false);

    await reparto("POST", "/clabe", datos); // igual: no cuenta como cambio
    const auditoria = await prisma.auditoria.findMany({ where: { accion: "CLABE_CAMBIADA" } });
    assert.equal(auditoria.length, 1);
    assert.equal(JSON.stringify(auditoria).includes(CLABE), false);
  });
});
