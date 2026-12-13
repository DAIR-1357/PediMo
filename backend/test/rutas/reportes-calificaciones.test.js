// Reportes del cliente con fotos, y calificaciones del negocio y del repartidor.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { limpiar } = require("../../src/limpieza");
const { aplicarCambio } = require("../../src/sincronizacion");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, crearPedido, CLAVE_PRUEBA } = require("../ayudantes/baseDatos");
const { imagen } = require("../ayudantes/solicitudes");

const DIA_MS = 24 * 60 * 60 * 1000;

describe("reportes y calificaciones del cliente en pedimo_test", () => {
  let prisma, servidor, base, restaurante, repartidor, pedido, ana, reloj, avisos;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    servidor = crearApp(prisma, { ahora: () => reloj, enviarAviso: async (a) => avisos.push(a) }).listen(0);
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
    await limpiarTablas(prisma);
    await prisma.credencial.deleteMany({ where: { rol: "ADMINISTRADOR" } });
    ({ restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: "RECOGIDO", asignado: true }));
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: true, abierto: true, latitud: "17.666", longitud: "-99.38" } });
    ana = await prisma.cliente.create({ data: { nombre: "Ana", telefono: "7471112233" } });
    await deApp(pedido.id);
  });

  const deApp = (id, clienteId = ana.id, datos = {}) =>
    prisma.pedido.update({ where: { id }, data: { origen: "APP", clienteId, destinoLatitud: "17.676", destinoLongitud: "-99.38", ...datos } });

  async function llamar(ruta, { rol, id, cuerpo } = {}) {
    const r = await fetch(base + ruta, {
      method: cuerpo === undefined ? "GET" : "POST",
      headers: { ...(rol ? await autorizar(prisma, rol, id) : {}), "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, ...(await r.json()) };
  }
  const comoCliente = (ruta, cuerpo, id = ana.id) => llamar(`/cliente/cuenta${ruta}`, { rol: "CLIENTE", id, cuerpo });
  const comoAdmin = (ruta, cuerpo) => llamar(`/admin${ruta}`, { rol: "ADMINISTRADOR", cuerpo });
  const reporte = (datos = {}) => ({ idRegistro: "r1", categoria: "FALTA_PRODUCTO", descripcion: "No vino el agua", pedidoId: pedido.id, ...datos });
  const foto = (texto = "foto") => ({ tipo: "REPORTE", imagen: imagen(texto) });

  async function entregar(id) {
    const r = await prisma.$transaction((tx) =>
      aplicarCambio(tx, { idCambio: `e${id}`, pedidoId: id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO", claveEntrega: CLAVE_PRUEBA, creadoEnCliente: reloj }, reloj)
    );
    assert.equal(r.resultado, "APLICADO");
  }
  const calificar = (cuerpo, id = pedido.id, clienteId) => comoCliente(`/pedidos/${id}/calificacion`, cuerpo, clienteId);

  test("el cliente reporta con fotos; el administrador las ve y responde, y se borran a los 30 días", async () => {
    const enviado = await comoCliente("/soporte", reporte({ fotos: [foto("a"), foto("b")] }));
    assert.equal(enviado.status, 201, JSON.stringify(enviado));
    assert.equal(enviado.reporte.fotos.length, 2);
    const repetido = await comoCliente("/soporte", reporte({ fotos: [foto("a"), foto("b")] }));
    assert.deepEqual([repetido.status, repetido.repetido, await prisma.foto.count()], [200, true, 2]);
    // En la base van cifradas.
    assert.ok(!Buffer.from((await prisma.foto.findFirst()).contenido).includes(Buffer.from(imagen("a"), "base64")));

    const [visto] = (await comoAdmin("/soporte?estado=ABIERTO")).reportes;
    assert.deepEqual(visto.autor, { rol: "CLIENTE", id: ana.id, nombre: "Ana", telefono: "7471112233" });
    const vistas = await Promise.all(visto.fotos.map((f) => comoAdmin(`/fotos/${f.id}`)));
    assert.deepEqual(vistas.map((f) => f.imagen).sort(), [imagen("a"), imagen("b")].sort());

    await prisma.sesion.updateMany({ where: { credencial: { clienteId: ana.id } }, data: { origen: "APP", tokenPush: "telefono-de-ana" } });
    assert.equal((await comoAdmin(`/soporte/${visto.id}/resolver`, { respuesta: "Te devolvemos el agua" })).status, 200);
    const [resuelto] = (await comoCliente("/soporte")).reportes;
    assert.deepEqual([resuelto.estado, resuelto.respuesta], ["RESUELTO", "Te devolvemos el agua"]);
    for (let i = 0; i < 50 && avisos.length === 0; i++) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(avisos.map((a) => a.tokenPush), ["telefono-de-ana"]);
    assert.doesNotMatch(JSON.stringify(avisos), /agua/);

    await limpiar(prisma, new Date(reloj.getTime() + 30 * DIA_MS - 1));
    assert.equal(await prisma.foto.count(), 2);
    await limpiar(prisma, new Date(reloj.getTime() + 30 * DIA_MS));
    assert.deepEqual([await prisma.foto.count(), await prisma.reporteSoporte.count()], [0, 1]);
  });

  test("rechaza reportes inválidos, de pedidos ajenos y fotos de más, sin guardar nada", async () => {
    const otro = await prisma.cliente.create({ data: { nombre: "Luis", telefono: "7474445566" } });
    const casos = [
      [{ categoria: "CUENTA" }, 400], [{ pedidoId: null }, 400], [{ descripcion: " " }, 400], [{ fotos: "x" }, 400],
      [{ fotos: [foto(), foto(), foto(), foto()] }, 400], [{ fotos: [{ tipo: "INE_FRENTE", imagen: imagen() }] }, 400],
      [{ fotos: [{ tipo: "REPORTE", imagen: "bm8=" }] }, 400], [{ pedidoId: 999999 }, 404],
    ];
    for (const [datos, status] of casos) assert.equal((await comoCliente("/soporte", reporte(datos))).status, status, JSON.stringify(datos));
    assert.equal((await comoCliente("/soporte", reporte(), otro.id)).status, 404);
    assert.equal((await llamar("/cliente/cuenta/soporte", { cuerpo: reporte() })).status, 401);
    // Las categorías del cliente y las fotos no son de los demás.
    const deRepartidor = (datos) => llamar("/repartidor/soporte", { rol: "REPARTIDOR", id: repartidor.id, cuerpo: reporte(datos) });
    assert.equal((await deRepartidor({})).status, 400);
    assert.deepEqual((await deRepartidor({ categoria: "PEDIDO", fotos: [foto()] })).reporte.fotos, []);
    assert.deepEqual([await prisma.reporteSoporte.count(), await prisma.foto.count()], [1, 0]);
  });

  test("califica una vez, solo entregado y hasta 7 días después", async () => {
    assert.equal((await calificar({ negocio: 5, entrega: 4 })).status, 409);
    assert.equal((await comoCliente(`/pedidos/${pedido.id}`)).pedido.calificarHasta, null);
    await entregar(pedido.id);
    assert.equal((await comoCliente(`/pedidos/${pedido.id}`)).pedido.calificarHasta, "2026-12-21T18:00:00.000Z");
    for (const cuerpo of [{}, { negocio: 0, entrega: 5 }, { negocio: 5, entrega: 6 }, { negocio: 4.5, entrega: 5 }, { negocio: 5 }, { negocio: 5, entrega: 5, comentario: "x".repeat(301) }]) {
      assert.equal((await calificar(cuerpo)).status, 400, JSON.stringify(cuerpo));
    }
    const otro = await prisma.cliente.create({ data: { nombre: "Luis", telefono: "7474445566" } });
    assert.equal((await calificar({ negocio: 5, entrega: 5 }, pedido.id, otro.id)).status, 404);

    const ultimo = reloj.getTime() + 7 * DIA_MS;
    reloj = new Date(ultimo + 1);
    assert.equal((await calificar({ negocio: 5, entrega: 5 })).status, 409);
    reloj = new Date(ultimo);
    const a_la_vez = await Promise.all([calificar({ negocio: 5, entrega: 4, comentario: " Muy rico " }), calificar({ negocio: 5, entrega: 4, comentario: " Muy rico " })]);
    assert.deepEqual(a_la_vez.map((r) => r.status).sort(), [201, 409]);
    const { pedido: visto } = await comoCliente(`/pedidos/${pedido.id}`);
    assert.deepEqual([visto.calificacion, visto.calificarHasta], [{ negocio: 5, entrega: 4, comentario: "Muy rico" }, null]);
  });

  test("el promedio del negocio es público desde 5; lo demás solo lo ve el administrador", async () => {
    const ids = [pedido.id];
    for (let i = 0; i < 4; i++) {
      const otro = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "RECOGIDO" });
      await deApp(otro.id);
      ids.push(otro.id);
    }
    const publica = async () => [
      (await llamar("/catalogo/negocios")).negocios[0].calificacion,
      (await llamar(`/catalogo/negocios/${restaurante.id}`)).negocio.calificacion,
      (await llamar("/catalogo/buscar?q=fonda")).negocios[0].calificacion,
    ];
    for (const [i, id] of ids.entries()) {
      assert.deepEqual(await publica(), [null, null, null]);
      await entregar(id);
      assert.equal((await calificar({ negocio: i === 0 ? 3 : 5, entrega: 2, comentario: i === 0 ? "Llegó frío" : null }, id)).status, 201);
    }
    assert.deepEqual(await publica(), Array(3).fill({ promedio: 4.6, cantidad: 5 }));
    assert.doesNotMatch(JSON.stringify(await llamar(`/catalogo/negocios/${restaurante.id}`)), /Llegó frío/);

    const negocio = await comoAdmin(`/restaurantes/${restaurante.id}/calificaciones`);
    assert.deepEqual([negocio.resumen, negocio.recientes.length], [{ promedio: 4.6, cantidad: 5 }, 5]);
    assert.equal(negocio.recientes.at(-1).comentario, "Llegó frío");
    assert.deepEqual((await comoAdmin(`/repartidores/${repartidor.id}/calificaciones`)).resumen, { promedio: 2, cantidad: 5 });
    assert.equal((await llamar(`/admin/repartidores/${repartidor.id}/calificaciones`, { rol: "CLIENTE", id: ana.id })).status, 403);
  });
});
