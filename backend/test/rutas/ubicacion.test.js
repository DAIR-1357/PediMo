// Ubicación del repartidor: la manda solo mientras lleva un pedido (RECOGIDO).
// La ve en el mapa solo el cliente con cuenta dueño del pedido; el enlace de WhatsApp solo dice si ya casi llega.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { crearTiempoReal } = require("../../src/tiempoReal");
const { crearUbicaciones, INTERVALO_MINIMO_MS, VIGENCIA_MS } = require("../../src/ubicaciones");
const { generarTokenCliente } = require("../../src/claveEntrega");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, CLAVE_PRUEBA } = require("../ayudantes/baseDatos");

const CASA = { latitud: 17.676, longitud: -99.38 };
const CERCA = { latitud: 17.674, longitud: -99.38 }; // 222 m
const LEJOS = { latitud: 17.671, longitud: -99.38 }; // 556 m

describe("ubicación del repartidor en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ahora;
  let avisos;
  let repartidor;
  let pedido;
  let ana;
  let token;
  let ubicaciones;
  let push; // avisos a la app del cliente

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    const tiempoReal = crearTiempoReal();
    tiempoReal.avisarUbicacion = (pedidoIds, restauranteIds) => avisos.push([pedidoIds, restauranteIds]);
    const reloj = () => ahora;
    servidor = crearApp(prisma, {
      ahora: reloj,
      tiempoReal,
      ubicaciones: (ubicaciones = crearUbicaciones({ ahora: reloj })),
      enviarAviso: async (aviso) => void push.push(aviso),
    }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });

  beforeEach(async () => {
    ahora = new Date("2026-12-14T18:00:00Z");
    avisos = [];
    await limpiarTablas(prisma);
    const ejemplo = await crearPedidoEjemplo(prisma, { estado: "RECOGIDO", asignado: true });
    repartidor = ejemplo.repartidor;
    ubicaciones.borrar(repartidor.id); // los ids se repiten entre pruebas
    ana = await prisma.cliente.create({ data: { nombre: "Ana López", telefono: "7471112233" } });
    token = generarTokenCliente();
    pedido = await prisma.pedido.update({
      where: { id: ejemplo.pedido.id },
      data: { clienteId: ana.id, origen: "APP", destinoLatitud: CASA.latitud, destinoLongitud: CASA.longitud, tokenCliente: token },
    });
    // Ana tiene la app abierta en su teléfono: ahí le llegan los avisos.
    await autorizar(prisma, "CLIENTE", ana.id);
    await prisma.sesion.updateMany({ where: { credencial: { clienteId: ana.id } }, data: { origen: "APP", tokenPush: "tel-ana" } });
    push = []; // al final: un aviso de la prueba anterior puede llegar después de que termine
  });

  async function llamar(ruta, { rol, id, cuerpo } = {}) {
    const r = await fetch(base + ruta, {
      method: cuerpo === undefined ? "GET" : "POST",
      headers: {
        ...(rol ? await autorizar(prisma, rol, id) : {}),
        ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, datos: JSON.parse(texto), texto };
  }
  const mandar = (punto) => llamar("/repartidor/ubicacion", { rol: "REPARTIDOR", id: repartidor.id, cuerpo: punto });
  const verComoAna = (ruta) => llamar(`/cliente/cuenta/pedidos/${pedido.id}${ruta}`, { rol: "CLIENTE", id: ana.id });
  const avanzar = (ms) => { ahora = new Date(ahora.getTime() + ms); };
  /** Los avisos salen después de responder: se espera a que lleguen. */
  async function textosPush(cuantos) {
    for (let i = 0; i < 50 && push.length < cuantos; i++) await new Promise((r) => setTimeout(r, 20));
    await new Promise((r) => setTimeout(r, 50)); // y que no llegue uno de más
    return push.map((a) => a.texto);
  }
  const entregar = (idCambio = "u-1") =>
    llamar("/repartidor/sincronizar", {
      rol: "REPARTIDOR",
      id: repartidor.id,
      cuerpo: { cambios: [{ idCambio, pedidoId: pedido.id, a: "ENTREGADO", claveEntrega: CLAVE_PRUEBA, horaTelefono: ahora.toISOString() }] },
    });

  test("con RECOGIDO la guarda, avisa al pedido y el dueño la ve con la distancia", async () => {
    const r = await mandar({ ...LEJOS, precision: 15.4 });
    assert.equal(r.status, 200, r.texto);
    assert.deepEqual(r.datos, { ok: true, compartir: true });
    assert.deepEqual(avisos, [[[pedido.id], []]]);

    const u = await verComoAna("/ubicacion");
    assert.equal(u.status, 200, u.texto);
    assert.deepEqual(u.datos.ubicacion, { ...LEJOS, precision: 15, actualizadaEn: ahora.toISOString(), metros: 556, porLlegar: false });
    assert.equal((await verComoAna("")).datos.pedido.porLlegar, false);

    avanzar(INTERVALO_MINIMO_MS);
    await mandar(CERCA);
    assert.equal((await verComoAna("/ubicacion")).datos.ubicacion.porLlegar, true);
    assert.equal((await verComoAna("")).datos.pedido.porLlegar, true);
  });

  test("puntos muy seguidos se aceptan sin guardarse ni avisar", async () => {
    await mandar(LEJOS);
    avanzar(1000);
    const r = await mandar(CERCA);
    assert.equal(r.status, 200);
    assert.equal(avisos.length, 1);
    assert.equal((await verComoAna("/ubicacion")).datos.ubicacion.latitud, LEJOS.latitud);
  });

  test("mientras va por el pedido lo ve el negocio y no el cliente; desde que lo recoge, al revés", async () => {
    const verComoNegocio = async () => (await llamar(`/restaurante/pedidos/${pedido.id}/ubicacion`, { rol: "RESTAURANTE", id: pedido.restauranteId })).datos;
    await prisma.restaurante.update({ where: { id: pedido.restauranteId }, data: { latitud: "17.666000", longitud: "-99.380000" } });
    await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: "ASIGNADO" } });
    assert.equal((await verComoNegocio()).ubicacion, null);
    assert.equal((await mandar(LEJOS)).status, 200);
    assert.deepEqual(avisos, [[[], [pedido.restauranteId]]]);
    assert.deepEqual(await verComoNegocio(), {
      ok: true, negocio: { latitud: 17.666, longitud: -99.38 }, ubicacion: { ...LEJOS, actualizadaEn: ahora.toISOString(), metros: 556 },
    });
    assert.equal((await verComoAna("/ubicacion")).datos.ubicacion, null);

    await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: "RECOGIDO" } });
    assert.equal((await verComoNegocio()).ubicacion, null);
    assert.equal((await verComoAna("/ubicacion")).datos.ubicacion.latitud, LEJOS.latitud);

    const otro = await prisma.restaurante.create({ data: { nombre: "Otro", direccion: "Centro 2", contacto: "7471110002" } });
    assert.equal((await llamar(`/restaurante/pedidos/${pedido.id}/ubicacion`, { rol: "RESTAURANTE", id: otro.id })).status, 404);
  });

  test("sin pedido activo responde 409 con compartir:false; coordenadas inválidas, 400", async () => {
    await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: "ENTREGADO" } });
    const r = await mandar(LEJOS);
    assert.equal(r.status, 409);
    assert.equal(r.datos.compartir, false);
    assert.equal((await verComoAna("/ubicacion")).datos.ubicacion, null);

    for (const malo of [{}, { latitud: 91, longitud: 0 }, { latitud: "17.6", longitud: -99 }, { ...LEJOS, precision: -1 }]) {
      const m = await mandar(malo);
      assert.equal(m.status, 400, JSON.stringify(malo));
      assert.equal(m.datos.ok, false);
    }
    assert.equal((await llamar("/repartidor/ubicacion", { cuerpo: LEJOS })).status, 401);
  });

  test("solo el dueño: otro cliente recibe 404; el punto vence a los 2 minutos", async () => {
    await mandar(LEJOS);
    const beto = await prisma.cliente.create({ data: { nombre: "Beto", telefono: "7479998877" } });
    const otro = await llamar(`/cliente/cuenta/pedidos/${pedido.id}/ubicacion`, { rol: "CLIENTE", id: beto.id });
    assert.equal(otro.status, 404);
    assert.ok(!otro.texto.includes(String(LEJOS.latitud)));

    avanzar(VIGENCIA_MS + 1);
    assert.equal((await verComoAna("/ubicacion")).datos.ubicacion, null);
  });

  test("al entregar deja de verse aunque el punto siga vigente", async () => {
    await mandar(LEJOS);
    const r = await llamar("/repartidor/sincronizar", {
      rol: "REPARTIDOR",
      id: repartidor.id,
      cuerpo: { cambios: [{ idCambio: "u-1", pedidoId: pedido.id, a: "ENTREGADO", claveEntrega: CLAVE_PRUEBA, horaTelefono: ahora.toISOString() }] },
    });
    assert.equal(r.datos.resultados[0].resultado, "APLICADO", r.texto);
    assert.equal((await verComoAna("/ubicacion")).datos.ubicacion, null);

    // Si lo vuelven a poner en camino, el punto anterior ya no existe.
    await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: "RECOGIDO" } });
    assert.equal((await verComoAna("/ubicacion")).datos.ubicacion, null);
  });

  test("enlace de WhatsApp: dice si ya casi llega y la hora estimada, nunca coordenadas", async () => {
    const listo = new Date("2026-12-14T18:20:00Z");
    await prisma.pedido.update({ where: { id: pedido.id }, data: { aceptadoEn: ahora, listoEstimado: listo } });
    let enlace = await llamar(`/cliente/pedidos/${token}`);
    assert.equal(enlace.status, 200, enlace.texto);
    assert.equal(enlace.datos.pedido.porLlegar, null);
    assert.equal(enlace.datos.pedido.aceptadoEn, ahora.toISOString());
    assert.equal(enlace.datos.pedido.listoEstimado, listo.toISOString());

    await mandar(CERCA);
    enlace = await llamar(`/cliente/pedidos/${token}`);
    assert.equal(enlace.datos.pedido.porLlegar, true);
    for (const prohibido of ["latitud", "longitud", String(CERCA.latitud), String(CASA.latitud)]) {
      assert.ok(!enlace.texto.includes(prohibido), `el enlace incluye ${prohibido}`);
    }
  });

  // --- Avisos push al cliente de la app ---

  test("push: ya casi llega una sola vez y al entregar; título con el negocio, sin datos personales", async () => {
    await mandar(LEJOS);
    avanzar(INTERVALO_MINIMO_MS);
    await mandar(CERCA);
    avanzar(INTERVALO_MINIMO_MS);
    await mandar(CERCA); // ya se avisó: no se repite
    assert.deepEqual(await textosPush(1), ["Tu pedido ya casi llega. Ten lista tu clave de entrega"]);
    assert.deepEqual(push[0], { titulo: "Tu pedido de Fonda Prueba", texto: push[0].texto, etiqueta: `pedido-${pedido.id}`, ruta: `#/c/pedido/${pedido.id}`, tokenPush: "tel-ana" });

    const r = await entregar();
    assert.equal(r.datos.resultados[0].resultado, "APLICADO", r.texto);
    assert.equal((await textosPush(2))[1], "Tu pedido fue entregado. ¡Gracias por pedir con Pedimo!");
    await entregar(); // reenvío del mismo cambio: no avisa otra vez
    assert.equal((await textosPush(3)).length, 2);
  });

  test("push: al tomarlo y al recogerlo", async () => {
    await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: "PENDIENTE", repartidorId: null } });
    const tomado = await llamar(`/repartidor/pedidos/${pedido.id}/tomar`, { rol: "REPARTIDOR", id: repartidor.id, cuerpo: {} });
    assert.equal(tomado.status, 200, tomado.texto);
    const recogido = await llamar("/repartidor/sincronizar", {
      rol: "REPARTIDOR",
      id: repartidor.id,
      cuerpo: { cambios: [{ idCambio: "r-1", pedidoId: pedido.id, a: "RECOGIDO", horaTelefono: ahora.toISOString() }] },
    });
    assert.equal(recogido.datos.resultados[0].resultado, "APLICADO", recogido.texto);
    assert.deepEqual(await textosPush(2), ["Un repartidor va por tu pedido", "Tu pedido va en camino"]);
  });

  test("push: los pedidos que registra el negocio no tienen cliente con app y no avisan", async () => {
    await prisma.pedido.update({ where: { id: pedido.id }, data: { clienteId: null, origen: "NEGOCIO" } });
    await mandar(CERCA);
    await entregar();
    assert.deepEqual(await textosPush(1), []);
  });
});
