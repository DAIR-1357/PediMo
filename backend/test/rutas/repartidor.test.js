const { test, describe, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { leerIne } = require("../../src/ine");
const { crearApp } = require("../../src/app");
const {
  crearClientePrueba,
  verificarBase,
  verificarParalelismo,
  limpiarTablas,
  crearPedidoEjemplo,
  crearPedido,
  CLAVE_PRUEBA,
} = require("../ayudantes/baseDatos");

const DIA = "2026-11-25";

describe("rutas /api/repartidor en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let entornoOriginal;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    servidor = crearApp(prisma).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api/repartidor`;
  });

  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });

  // Cada prueba fija su entorno y se restaura al final.
  beforeEach(() => {
    entornoOriginal = { NODE_ENV: process.env.NODE_ENV, PEDIMO_ID_POR_ENCABEZADO: process.env.PEDIMO_ID_POR_ENCABEZADO };
    process.env.NODE_ENV = "test";
    process.env.PEDIMO_ID_POR_ENCABEZADO = "true";
  });
  afterEach(() => {
    for (const [clave, valor] of Object.entries(entornoOriginal)) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
  });

  const pedir = (ruta, { repartidorId, metodo = "GET", cuerpo } = {}) =>
    fetch(`${base}${ruta}`, {
      method: metodo,
      headers: {
        ...(repartidorId !== undefined ? { "X-Repartidor-Id": String(repartidorId) } : {}),
        ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });

  /** Repartidor con `activos` pedidos ASIGNADO y `pendientes` pedidos PENDIENTE disponibles. */
  async function escenario({ activos = 0, pendientes = 0 } = {}) {
    const { restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: "PENDIENTE" });
    const disponibles = [pedido];
    for (let i = 1; i < pendientes; i++) disponibles.push(await crearPedido(prisma, { restauranteId: restaurante.id }));
    const asignados = [];
    for (let i = 0; i < activos; i++) {
      asignados.push(await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "ASIGNADO" }));
    }
    return { restaurante, repartidor, disponibles: disponibles.slice(0, pendientes), asignados };
  }

  // --- Identificación ---

  test("401 sin encabezado X-Repartidor-Id", async () => {
    await limpiarTablas(prisma);
    const r = await pedir("/pedidos");
    assert.equal(r.status, 401);
    const cuerpo = await r.json();
    assert.equal(cuerpo.ok, false);
    assert.match(cuerpo.error, /X-Repartidor-Id/);
  });

  test("401 con NODE_ENV=production aunque llegue el encabezado", async () => {
    await limpiarTablas(prisma);
    const { repartidor } = await escenario();
    process.env.NODE_ENV = "production";
    for (const ruta of ["/pedidos", "/pedidos/disponibles", `/cierre?dia=${DIA}`]) {
      const r = await pedir(ruta, { repartidorId: repartidor.id });
      assert.equal(r.status, 401, ruta);
    }
    const r = await pedir("/pedidos/1/tomar", { repartidorId: repartidor.id, metodo: "POST" });
    assert.equal(r.status, 401);
  });

  test("401 si PEDIMO_ID_POR_ENCABEZADO no es true", async () => {
    await limpiarTablas(prisma);
    const { repartidor } = await escenario();
    delete process.env.PEDIMO_ID_POR_ENCABEZADO;
    assert.equal((await pedir("/pedidos", { repartidorId: repartidor.id })).status, 401);
  });

  test("401 con id inválido o inexistente; 403 si está suspendido", async () => {
    await limpiarTablas(prisma);
    const { repartidor } = await escenario();
    assert.equal((await pedir("/pedidos", { repartidorId: "abc" })).status, 401);
    assert.equal((await pedir("/pedidos", { repartidorId: 999999 })).status, 401);
    await prisma.repartidor.update({ where: { id: repartidor.id }, data: { estado: "SUSPENDIDO" } });
    assert.equal((await pedir("/pedidos", { repartidorId: repartidor.id })).status, 403);
  });

  // --- Listas ---

  test("GET /pedidos: solo ASIGNADO o RECOGIDO del repartidor, montos en centavos y sin clave de entrega", async () => {
    await limpiarTablas(prisma);
    const { restaurante, repartidor, asignados } = await escenario({ activos: 1, pendientes: 1 });
    await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "RECOGIDO" });
    await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "ENTREGADO" });

    const r = await pedir("/pedidos", { repartidorId: repartidor.id });
    assert.equal(r.status, 200);
    const { pedidos, sincronizadoEn } = await r.json();
    assert.deepEqual(pedidos.map((p) => p.estado).sort(), ["ASIGNADO", "RECOGIDO"]);
    const p = pedidos.find((x) => x.id === asignados[0].id);
    assert.equal(p.restaurante.direccion, "Centro 1");
    assert.equal(p.clienteDireccion, "Calle 2");
    assert.equal(p.totalCobrarCentavos, 33000);
    assert.equal(p.pagoRepartidorCentavos, 2700);
    assert.equal(p.claveEntrega, undefined);
    assert.equal(p.comisionRestaurante, undefined);
    assert.ok(!Number.isNaN(Date.parse(sincronizadoEn)));
  });

  test("GET /pedidos/disponibles: solo PENDIENTE sin repartidor, sin datos personales del cliente", async () => {
    await limpiarTablas(prisma);
    const { repartidor, disponibles } = await escenario({ activos: 1, pendientes: 2 });

    const r = await pedir("/pedidos/disponibles", { repartidorId: repartidor.id });
    assert.equal(r.status, 200);
    const { pedidos } = await r.json();
    assert.deepEqual(pedidos.map((p) => p.id), disponibles.map((p) => p.id));
    assert.equal(pedidos[0].clienteTelefono, undefined);
    assert.equal(pedidos[0].clienteNombre, undefined);
  });

  // --- Tomar ---

  test("tomar con 1 pedido activo: 200 y queda ASIGNADO con Auditoría", async () => {
    await limpiarTablas(prisma);
    const { repartidor, disponibles } = await escenario({ activos: 1, pendientes: 1 });

    const r = await pedir(`/pedidos/${disponibles[0].id}/tomar`, { repartidorId: repartidor.id, metodo: "POST" });
    assert.equal(r.status, 200);
    const { pedido } = await r.json();
    assert.equal(pedido.estado, "ASIGNADO");
    assert.equal(pedido.repartidorId, repartidor.id);
    const auditoria = await prisma.auditoria.findMany({ where: { entidadId: String(disponibles[0].id) } });
    assert.equal(auditoria.length, 1);
    assert.equal(auditoria[0].valorAnterior.estado, "PENDIENTE");
  });

  /** Auditoría debe tener `registros` filas y ninguna con la clave de entrega. */
  async function verificarAuditoriaSinClave(registros) {
    const auditoria = await prisma.auditoria.findMany();
    assert.equal(auditoria.length, registros);
    const texto = JSON.stringify(auditoria);
    assert.ok(!texto.includes(CLAVE_PRUEBA) && !texto.includes("claveEntrega"), "la clave está en Auditoría");
  }

  test("tomar no guarda la clave de entrega en Auditoría", async () => {
    await limpiarTablas(prisma);
    const { repartidor, disponibles } = await escenario({ pendientes: 1 });
    const r = await pedir(`/pedidos/${disponibles[0].id}/tomar`, { repartidorId: repartidor.id, metodo: "POST" });
    assert.equal(r.status, 200);
    await verificarAuditoriaSinClave(1);
  });

  test("recoger, entregar y cancelar no guardan la clave de entrega en Auditoría", async () => {
    await limpiarTablas(prisma);
    const { repartidor, asignados } = await escenario({ activos: 2 });
    const horaTelefono = "2026-11-25T18:00:00Z";
    const cambios = [
      { idCambio: "sin-clave-1", pedidoId: asignados[0].id, a: "RECOGIDO", horaTelefono },
      { idCambio: "sin-clave-2", pedidoId: asignados[0].id, a: "ENTREGADO", claveEntrega: CLAVE_PRUEBA, horaTelefono },
      { idCambio: "sin-clave-3", pedidoId: asignados[1].id, a: "CANCELADO", motivo: "Cliente no responde", horaTelefono },
    ];
    const r = await pedir("/sincronizar", { repartidorId: repartidor.id, metodo: "POST", cuerpo: { cambios } });
    const { resultados } = await r.json();
    assert.deepEqual(resultados.map((x) => x.resultado), ["APLICADO", "APLICADO", "APLICADO"]);
    await verificarAuditoriaSinClave(3);
  });

  test("tomar con 2 pedidos activos: 409 y el pedido sigue PENDIENTE", async () => {
    await limpiarTablas(prisma);
    const { repartidor, disponibles } = await escenario({ activos: 2, pendientes: 1 });

    const r = await pedir(`/pedidos/${disponibles[0].id}/tomar`, { repartidorId: repartidor.id, metodo: "POST" });
    assert.equal(r.status, 409);
    assert.match((await r.json()).error, /2 pedidos activos/);
    const enBase = await prisma.pedido.findUnique({ where: { id: disponibles[0].id } });
    assert.equal(enBase.estado, "PENDIENTE");
    assert.equal(enBase.repartidorId, null);
  });

  test("tomar un pedido ya tomado: 409; inexistente: 404; id inválido: 400", async () => {
    await limpiarTablas(prisma);
    const { restaurante, repartidor, disponibles } = await escenario({ pendientes: 1 });
    const otro = await prisma.repartidor.create({ data: { nombre: "Otro", telefono: "555-0009", ...leerIne("OTRO00000000000000") } });
    assert.equal((await pedir(`/pedidos/${disponibles[0].id}/tomar`, { repartidorId: otro.id, metodo: "POST" })).status, 200);
    assert.equal((await pedir(`/pedidos/${disponibles[0].id}/tomar`, { repartidorId: repartidor.id, metodo: "POST" })).status, 409);
    assert.equal((await pedir(`/pedidos/999999/tomar`, { repartidorId: repartidor.id, metodo: "POST" })).status, 404);
    assert.equal((await pedir(`/pedidos/abc/tomar`, { repartidorId: repartidor.id, metodo: "POST" })).status, 400);
    assert.ok(restaurante);
  });

  test("dos tomas simultáneas con 1 pedido activo: exactamente una 200 y una 409", async () => {
    await limpiarTablas(prisma);
    await verificarParalelismo(prisma); // falla si el pool no permite dos conexiones a la vez
    const { repartidor, disponibles } = await escenario({ activos: 1, pendientes: 2 });

    const respuestas = await Promise.all(
      disponibles.map((p) => pedir(`/pedidos/${p.id}/tomar`, { repartidorId: repartidor.id, metodo: "POST" }))
    );
    assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
    const activos = await prisma.pedido.count({ where: { repartidorId: repartidor.id, estado: { in: ["ASIGNADO", "RECOGIDO"] } } });
    assert.equal(activos, 2);
  });

  // --- Sincronizar ---

  test("sincronizar: un cambio válido y uno inválido responden cada uno; repetir el lote no duplica", async () => {
    await limpiarTablas(prisma);
    const { restaurante, repartidor, asignados } = await escenario({ activos: 1 });
    const cancelado = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "CANCELADO" });

    const lote = {
      cambios: [
        { idCambio: "lote-1", pedidoId: asignados[0].id, a: "RECOGIDO", horaTelefono: "2026-11-25T18:00:00.000Z" },
        { idCambio: "lote-2", pedidoId: cancelado.id, a: "ENTREGADO", horaTelefono: "2026-11-25T18:01:00.000Z" },
      ],
    };

    const r1 = await pedir("/sincronizar", { repartidorId: repartidor.id, metodo: "POST", cuerpo: lote });
    assert.equal(r1.status, 200);
    const { resultados } = await r1.json();
    assert.equal(resultados[0].resultado, "APLICADO");
    assert.equal(resultados[0].pedido.estado, "RECOGIDO");
    assert.equal(resultados[1].resultado, "RECHAZADO");
    assert.equal(resultados[1].pedido.estado, "CANCELADO"); // versión del servidor
    assert.match(resultados[1].razon, /Transición no permitida/);

    const r2 = await pedir("/sincronizar", { repartidorId: repartidor.id, metodo: "POST", cuerpo: lote });
    const repetidos = (await r2.json()).resultados;
    assert.deepEqual(repetidos.map((x) => [x.resultado, x.repetido]), [["APLICADO", true], ["RECHAZADO", true]]);
    assert.equal(await prisma.cambioSincronizado.count(), 2);
    assert.equal(await prisma.auditoria.count(), 1);
    assert.equal((await prisma.pedido.findUnique({ where: { id: asignados[0].id } })).estado, "RECOGIDO");
  });

  test("sincronizar no acepta a=ASIGNADO ni cambios mal formados; lote inválido: 400", async () => {
    await limpiarTablas(prisma);
    const { repartidor, disponibles } = await escenario({ pendientes: 1 });

    const r = await pedir("/sincronizar", {
      repartidorId: repartidor.id,
      metodo: "POST",
      cuerpo: {
        cambios: [
          { idCambio: "x-1", pedidoId: disponibles[0].id, a: "ASIGNADO", horaTelefono: "2026-11-25T18:00:00.000Z" },
          { idCambio: "x-2", pedidoId: disponibles[0].id, a: "RECOGIDO", horaTelefono: "ayer" },
          { idCambio: "x-3", pedidoId: 999999, a: "RECOGIDO", horaTelefono: "2026-11-25T18:00:00.000Z" },
        ],
      },
    });
    assert.equal(r.status, 200);
    const { resultados } = await r.json();
    assert.deepEqual(resultados.map((x) => x.resultado), ["ERROR", "ERROR", "ERROR"]);
    assert.match(resultados[0].error, /tomar/);
    assert.equal((await prisma.pedido.findUnique({ where: { id: disponibles[0].id } })).estado, "PENDIENTE");
    assert.equal(await prisma.cambioSincronizado.count(), 0);

    assert.equal((await pedir("/sincronizar", { repartidorId: repartidor.id, metodo: "POST", cuerpo: {} })).status, 400);
    assert.equal((await pedir("/sincronizar", { repartidorId: repartidor.id, metodo: "POST", cuerpo: { cambios: [] } })).status, 400);
  });

  test("sincronizar rechazado de otro repartidor no expone datos del cliente", async () => {
    await limpiarTablas(prisma);
    const { asignados } = await escenario({ activos: 1 });
    const otro = await prisma.repartidor.create({ data: { nombre: "Otro", telefono: "555-0009", ...leerIne("OTRO00000000000000") } });

    const r = await pedir("/sincronizar", {
      repartidorId: otro.id,
      metodo: "POST",
      cuerpo: { cambios: [{ idCambio: "ajeno-1", pedidoId: asignados[0].id, a: "RECOGIDO", horaTelefono: "2026-11-25T18:00:00.000Z" }] },
    });
    const [resultado] = (await r.json()).resultados;
    assert.equal(resultado.resultado, "RECHAZADO");
    assert.deepEqual(resultado.pedido, { id: asignados[0].id, estado: "ASIGNADO" });
  });

  // --- Clave de entrega ---

  test("sincronizar ENTREGADO: clave correcta APLICADO, incorrecta RECHAZADO con 'clave incorrecta'", async () => {
    await limpiarTablas(prisma);
    const { restaurante, repartidor } = await escenario();
    const a = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "RECOGIDO" });
    const b = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "RECOGIDO" });

    const r = await pedir("/sincronizar", {
      repartidorId: repartidor.id,
      metodo: "POST",
      cuerpo: {
        cambios: [
          { idCambio: "c-1", pedidoId: a.id, a: "ENTREGADO", claveEntrega: CLAVE_PRUEBA, horaTelefono: "2026-11-25T18:00:00.000Z" },
          { idCambio: "c-2", pedidoId: b.id, a: "ENTREGADO", claveEntrega: "0000", horaTelefono: "2026-11-25T18:01:00.000Z" },
        ],
      },
    });
    const { resultados } = await r.json();
    assert.equal(resultados[0].resultado, "APLICADO");
    assert.equal(resultados[1].resultado, "RECHAZADO");
    assert.equal(resultados[1].razon, "clave incorrecta");
    assert.equal(resultados[1].pedido.estado, "RECOGIDO");
    assert.equal((await prisma.pedido.findUnique({ where: { id: b.id } })).intentosClave, 1);
  });

  test("la clave de entrega no aparece en ninguna respuesta del repartidor", async () => {
    await limpiarTablas(prisma);
    const { restaurante, repartidor, disponibles } = await escenario({ activos: 0, pendientes: 2 });
    const recogido = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "RECOGIDO" });
    const otroRecogido = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "RECOGIDO", dia: DIA });

    const cuerpos = [];
    const texto = async (respuesta) => {
      const t = await respuesta.text();
      cuerpos.push(t);
      return t;
    };

    await texto(await pedir("/pedidos", { repartidorId: repartidor.id }));
    await texto(await pedir("/pedidos/disponibles", { repartidorId: repartidor.id }));
    await texto(await pedir(`/pedidos/${disponibles[0].id}/tomar`, { repartidorId: repartidor.id, metodo: "POST" }));
    await texto(
      await pedir("/sincronizar", {
        repartidorId: repartidor.id,
        metodo: "POST",
        cuerpo: {
          cambios: [
            { idCambio: "k-1", pedidoId: otroRecogido.id, a: "ENTREGADO", claveEntrega: CLAVE_PRUEBA, horaTelefono: "2026-11-25T18:00:00.000Z" },
            { idCambio: "k-2", pedidoId: recogido.id, a: "ENTREGADO", claveEntrega: "0000", horaTelefono: "2026-11-25T18:01:00.000Z" },
            { idCambio: "k-3", pedidoId: disponibles[1].id, a: "RECOGIDO", horaTelefono: "2026-11-25T18:02:00.000Z" },
          ],
        },
      })
    );
    await texto(await pedir(`/cierre?dia=${DIA}`, { repartidorId: repartidor.id }));

    assert.equal(cuerpos.length, 5);
    // Las respuestas tienen contenido (no se pasa la prueba por cuerpos vacíos).
    assert.ok(JSON.parse(cuerpos[4]).pedidosEntregados === 1);
    for (const [i, cuerpo] of cuerpos.entries()) {
      assert.ok(!cuerpo.includes(CLAVE_PRUEBA), `respuesta ${i} contiene la clave`);
      assert.ok(!cuerpo.includes("claveEntrega"), `respuesta ${i} contiene el campo claveEntrega`);
      assert.ok(!cuerpo.includes("intentosClave"), `respuesta ${i} contiene intentosClave`);
    }
  });

  // --- Cierre ---

  test("cierre del ejemplo: efectivo $3, ganancias $27, cobrado $330; ignora otros días y estados", async () => {
    await limpiarTablas(prisma);
    const { restaurante, repartidor } = await escenario();
    await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "ENTREGADO", dia: DIA });
    await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "ENTREGADO", dia: "2026-11-24" });
    await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "RECOGIDO", dia: DIA });
    await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "CANCELADO", dia: DIA });

    const r = await pedir(`/cierre?dia=${DIA}`, { repartidorId: repartidor.id });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), {
      ok: true,
      dia: DIA,
      pedidosEntregados: 1,
      efectivoAEntregar: { centavos: 300, pesos: "$3.00" },
      ganancias: { centavos: 2700, pesos: "$27.00" },
      totalCobrado: { centavos: 33000, pesos: "$330.00" },
    });
  });

  // --- Pago anticipado: el restaurante ya cobró la comida; el repartidor solo cobra el envío ---

  /** Dos pedidos iguales del repartidor: el primero con la comida pagada por anticipado. */
  async function anticipadoYNormal(estado) {
    await limpiarTablas(prisma);
    const { restaurante, repartidor } = await escenario();
    const datos = { restauranteId: restaurante.id, repartidorId: estado === "PENDIENTE" ? null : repartidor.id, estado, dia: DIA };
    const anticipado = await crearPedido(prisma, datos);
    await prisma.pedido.update({ where: { id: anticipado.id }, data: { pagadoAnticipado: true } });
    return { repartidor, anticipado, normal: await crearPedido(prisma, datos) };
  }
  const montos = (p) => [
    p.pagadoAnticipado, p.totalCobrarCentavos, p.montoComidaCentavos, p.tarifaClienteCentavos, p.pagoRepartidorCentavos, p.comisionEnvioCentavos,
  ];
  const MONTOS_ANTICIPADO = [true, 3000, 30000, 3000, 2700, 300];
  const MONTOS_NORMAL = [false, 33000, 30000, 3000, 2700, 300];

  test("pago anticipado: al sincronizar ENTREGADO solo se cobra la tarifa; sin él, comida y tarifa", async () => {
    const { repartidor, anticipado, normal } = await anticipadoYNormal("RECOGIDO");
    const cambios = [anticipado, normal].map((p) => ({
      idCambio: `pa-${p.id}`, pedidoId: p.id, a: "ENTREGADO", claveEntrega: CLAVE_PRUEBA, horaTelefono: "2026-11-25T18:00:00.000Z",
    }));
    const r = await pedir("/sincronizar", { repartidorId: repartidor.id, metodo: "POST", cuerpo: { cambios } });
    const { resultados } = await r.json();
    assert.deepEqual(resultados.map((x) => x.resultado), ["APLICADO", "APLICADO"]);
    assert.deepEqual(resultados.map((x) => montos(x.pedido)), [MONTOS_ANTICIPADO, MONTOS_NORMAL]);
  });

  test("pago anticipado: el cierre no cuenta esa comida como cobrada y el envío sigue igual", async () => {
    const { repartidor } = await anticipadoYNormal("ENTREGADO");
    const c = await (await pedir(`/cierre?dia=${DIA}`, { repartidorId: repartidor.id })).json();
    assert.deepEqual(
      [c.pedidosEntregados, c.totalCobrado.centavos, c.efectivoAEntregar.centavos, c.ganancias.centavos],
      [2, 3000 + 33000, 600, 5400]
    );
  });

  for (const [ruta, estado] of [["/pedidos", "ASIGNADO"], ["/pedidos/disponibles", "PENDIENTE"]]) {
    test(`pago anticipado: GET ${ruta} lo indica y da el total por cobrar`, async () => {
      const { repartidor, anticipado, normal } = await anticipadoYNormal(estado);
      const { pedidos } = await (await pedir(ruta, { repartidorId: repartidor.id })).json();
      const deId = (id) => montos(pedidos.find((p) => p.id === id));
      assert.deepEqual([deId(anticipado.id), deId(normal.id)], [MONTOS_ANTICIPADO, MONTOS_NORMAL]);
    });
  }

  test("cierre sin entregas da ceros; día inválido: 400", async () => {
    await limpiarTablas(prisma);
    const { repartidor } = await escenario();
    const r = await pedir(`/cierre?dia=${DIA}`, { repartidorId: repartidor.id });
    assert.deepEqual((await r.json()).efectivoAEntregar, { centavos: 0, pesos: "$0.00" });
    for (const malo of ["", "?dia=25-11-2026", "?dia=2026-02-30"]) {
      assert.equal((await pedir(`/cierre${malo}`, { repartidorId: repartidor.id })).status, 400, malo);
    }
  });
});
