// Meta semanal y referidos del repartidor.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { abonarBonos } = require("../../src/bonos");
const { sembrar } = require("../ayudantes/reglas");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, crearPedido } = require("../ayudantes/baseDatos");

const LUNES = new Date("2026-12-21T16:00:00Z"); // 10 am; la semana que cerró es del 14 al 20
const en = (instante, dias) => new Date(instante.getTime() + dias * 24 * 3600_000);

describe("bonos del repartidor en pedimo_test", () => {
  let prisma, servidor, base, ahora, restaurante, repartidor, original;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma);
    const { id, ...vigentes } = await prisma.parametros.findFirst({ where: { vigenteHasta: null } });
    original = vigentes;
    servidor = crearApp(prisma, { ahora: () => ahora }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    await ponerReglas({});
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    ahora = LUNES;
    await limpiarTablas(prisma);
    await ponerReglas({ metaEntregas: 2, bonoMeta: "100" });
    ({ restaurante, repartidor } = await crearPedidoEjemplo(prisma));
    await prisma.pedido.deleteMany();
  });

  /** Una sola fila de parámetros, vigente desde antes de las pruebas. */
  async function ponerReglas(reglas, desde = new Date("2026-01-01T00:00:00Z")) {
    await prisma.parametros.deleteMany();
    await prisma.parametros.create({ data: { ...original, ...reglas, vigenteDesde: desde, vigenteHasta: null } });
  }
  async function llamar(rol, id, metodo, ruta, cuerpo) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(await autorizar(prisma, rol, id)), "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  const reparto = (ruta, id = repartidor.id) => llamar("REPARTIDOR", id, "GET", `/repartidor${ruta}`);
  const admin = (metodo, ruta, cuerpo) => llamar("ADMINISTRADOR", undefined, metodo, `/admin${ruta}`, cuerpo);
  const entregar = async (cuantos, dia, repartidorId = repartidor.id) => {
    for (let i = 0; i < cuantos; i++) await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId, estado: "ENTREGADO", dia });
  };

  test("la meta se abona una sola vez y cuenta en su saldo, su corte, su semana y la utilidad", async () => {
    await entregar(1, "2026-12-14");
    await entregar(1, "2026-12-20");
    await entregar(5, "2026-12-21"); // otra semana
    const utilidad = async () => (await admin("GET", "/reportes?desde=2026-12-14&hasta=2026-12-20")).datos.utilidadCentavos;
    const antes = await utilidad();
    await Promise.all([abonarBonos(prisma, ahora), abonarBonos(prisma, ahora)]);
    assert.deepEqual(await abonarBonos(prisma, en(LUNES, 1)), []);
    assert.equal(await prisma.bonoRepartidor.count(), 1);

    const cuenta = (await reparto("/cuenta")).datos;
    assert.equal(cuenta.pendienteCentavos, 7 * 300 - 10000);
    assert.equal(cuenta.porPagarCentavos, 10000 - 7 * 300); // sin pasar de lo que le debe hoy
    assert.deepEqual(cuenta.bonos.map((b) => [b.tipo, b.montoCentavos, b.dia]), [["META", 10000, "2026-12-20"]]);
    const semana = (await reparto("/ganancias?semana=2026-12-14")).datos;
    assert.deepEqual([semana.total.bonosCentavos, semana.total.totalCentavos, semana.meta], [10000, 5400 + 10000, { entregas: 2, bonoCentavos: 10000, llevas: 2 }]);
    assert.equal((await utilidad()) - antes, -10000);
    assert.equal((await admin("GET", `/repartidores/${repartidor.id}/cuenta`)).datos.bonosCentavos, 10000);
  });

  test("sin llegar a la meta no gana; una entrega que se sincroniza el martes sí cuenta; desde el miércoles ya no", async () => {
    await entregar(1, "2026-12-16");
    assert.deepEqual(await abonarBonos(prisma, ahora), []);
    await entregar(1, "2026-12-17");
    assert.deepEqual(await abonarBonos(prisma, en(LUNES, 2)), []);
    assert.equal((await abonarBonos(prisma, en(LUNES, 1))).length, 1);
  });

  test("un cambio a media semana no mueve la meta de esa semana", async () => {
    await entregar(2, "2026-12-15");
    ahora = new Date("2026-12-16T18:00:00Z");
    assert.equal((await admin("PATCH", "/parametros", { metaEntregas: 50, bonoMetaCentavos: 50000 })).status, 200);
    assert.deepEqual((await reparto("/ganancias")).datos.meta, { entregas: 2, bonoCentavos: 10000, llevas: 2 });
    assert.deepEqual((await abonarBonos(prisma, LUNES)).map((b) => b.monto), ["100.00"]);
    ahora = LUNES;
    assert.equal((await reparto("/ganancias")).datos.meta.entregas, 50);
  });

  test("apagada: no hay meta ni código para invitar", async () => {
    await ponerReglas({});
    await entregar(40, "2026-12-15");
    assert.deepEqual(await abonarBonos(prisma, ahora), []);
    assert.equal((await reparto("/ganancias")).datos.meta, null);
    assert.equal((await reparto("/invitacion")).datos.invitacion, null);
  });

  describe("referidos", () => {
    let nuevo;
    const alta = new Date("2026-12-10T18:00:00Z");
    beforeEach(async () => {
      await ponerReglas({ referidoEntregas: 3, referidoDias: 10, bonoReferido: "50" });
      nuevo = await prisma.repartidor.create({
        data: { nombre: "Luis Pérez", telefono: "7475550009", ineHash: "b".repeat(64), ineUltimos4: "0009", invitadoPorId: repartidor.id, fechaAlta: alta },
      });
    });

    test("gana solo quien invita, una vez, cuando el invitado completa sus entregas en el plazo", async () => {
      await entregar(2, "2026-12-10", nuevo.id);
      assert.deepEqual(await abonarBonos(prisma, ahora), []);
      await entregar(1, "2026-12-20", nuevo.id); // día 11: fuera de plazo
      assert.deepEqual(await abonarBonos(prisma, ahora), []);
      await entregar(1, "2026-12-19", nuevo.id); // último día
      await Promise.all([abonarBonos(prisma, ahora), abonarBonos(prisma, ahora)]);
      await abonarBonos(prisma, ahora);
      assert.deepEqual((await prisma.bonoRepartidor.findMany()).map((b) => [b.repartidorId, b.invitadoId, b.monto.toFixed(2)]), [[repartidor.id, nuevo.id, "50.00"]]);
      assert.equal((await reparto("/cuenta")).datos.bonos[0].invitado, "Luis"); // sin apellidos
      const { invitacion } = (await reparto("/invitacion")).datos;
      assert.deepEqual([invitacion.invitados, invitacion.conBono, invitacion.bonoCentavos], [1, 1, 5000]);
    });

    test("valen las reglas del día de su alta, y no se paga a quien ya se dio de baja", async () => {
      await entregar(3, "2026-12-11", nuevo.id);
      await prisma.parametros.updateMany({ data: { vigenteHasta: new Date("2026-12-12T00:00:00Z") } });
      await prisma.parametros.create({ data: { ...original, vigenteDesde: new Date("2026-12-12T00:00:00Z"), vigenteHasta: null } }); // apagado
      await prisma.repartidor.update({ where: { id: repartidor.id }, data: { estado: "BAJA" } });
      assert.deepEqual(await abonarBonos(prisma, ahora), []);
      await prisma.repartidor.update({ where: { id: repartidor.id }, data: { estado: "ACTIVO" } });
      assert.equal((await abonarBonos(prisma, ahora)).length, 1);
    });

    test("el código es siempre el mismo, aunque se pida dos veces a la vez", async () => {
      const codigos = await Promise.all([1, 2, 3].map(async () => (await reparto("/invitacion")).datos.invitacion.codigo));
      assert.match(codigos[0], /^[A-HJ-NP-Z2-9]{6}$/);
      assert.equal(new Set(codigos).size, 1);
    });
  });
});
