// En la calle: el cliente que no sale, el botón de emergencia y el punto del negocio para abrir la ruta.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { limpiar } = require("../../src/limpieza");
const { crearTiempoReal } = require("../../src/tiempoReal");
const { crearUbicaciones } = require("../../src/ubicaciones");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, CLAVE_PRUEBA } = require("../ayudantes/baseDatos");

const MINUTO = 60_000;
const CASA = { latitud: 17.676, longitud: -99.38 };
const CERCA = { latitud: 17.674, longitud: -99.38 }; // 222 m
const LEJOS = { latitud: 17.671, longitud: -99.38 }; // 556 m

describe("espera al cliente y emergencia en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ahora;
  let ubicaciones;
  let emergencias;
  let push;
  let repartidor;
  let restaurante;
  let pedido;
  let ana;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await prisma.parametros.deleteMany();
    await sembrar(prisma);
    const reloj = () => ahora;
    const tiempoReal = crearTiempoReal();
    tiempoReal.avisarEmergencia = () => (emergencias += 1);
    servidor = crearApp(prisma, {
      ahora: reloj,
      tiempoReal,
      ubicaciones: (ubicaciones = crearUbicaciones({ ahora: reloj })),
      enviarAviso: async (aviso) => void push.push(aviso.texto),
    }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    // Los cambios de reglas quedan con la fecha de la prueba: otras pruebas usan la hora real.
    await prisma?.parametros.deleteMany();
    if (prisma) await sembrar(prisma);
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    ahora = new Date("2026-12-14T18:00:00Z");
    emergencias = 0;
    await limpiarTablas(prisma);
    let ejemplo;
    ({ repartidor, restaurante, pedido: ejemplo } = await crearPedidoEjemplo(prisma, { estado: "RECOGIDO", asignado: true }));
    ubicaciones.borrar(repartidor.id);
    ana = await prisma.cliente.create({ data: { nombre: "Ana López", telefono: "7471112233" } });
    pedido = await prisma.pedido.update({
      where: { id: ejemplo.id },
      data: { clienteId: ana.id, origen: "APP", destinoLatitud: CASA.latitud, destinoLongitud: CASA.longitud },
    });
    await autorizar(prisma, "CLIENTE", ana.id);
    await prisma.sesion.updateMany({ where: { credencial: { clienteId: ana.id } }, data: { origen: "APP", tokenPush: "tel-ana" } });
    push = [];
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
  const admin = (metodo, ruta, cuerpo) => llamar("ADMINISTRADOR", undefined, metodo, `/admin${ruta}`, cuerpo);
  const esperar = () => reparto("POST", `/pedidos/${pedido.id}/espera`, {});
  const cambio = async (idCambio, datos) =>
    (await reparto("POST", "/sincronizar", { cambios: [{ idCambio, pedidoId: pedido.id, horaTelefono: ahora.toISOString(), ...datos }] })).datos.resultados[0];
  const ausente = (idCambio) => cambio(idCambio, { a: "CANCELADO", motivo: "No salió", causa: "AUSENTE" });
  const avanzar = (ms) => { ahora = new Date(ahora.getTime() + ms); };
  const bloqueada = async () => (await prisma.cliente.findUnique({ where: { id: ana.id } })).bloqueadoPorImpago;
  const leer = () => prisma.pedido.findUnique({ where: { id: pedido.id } });

  test("solo en la puerta: sin ubicación o lejos no empieza la espera", async () => {
    assert.match((await esperar()).datos.error, /No tenemos tu ubicación/);
    ubicaciones.guardar(repartidor.id, LEJOS);
    const lejos = await esperar();
    assert.equal(lejos.status, 409);
    assert.match(lejos.datos.error, /Todavía no estás/);
    assert.equal((await leer()).esperaHasta, null);
  });

  test("efectivo: avisa una vez, cancela solo al terminar los 10 minutos y bloquea al cliente", async () => {
    assert.equal((await ausente("a-0")).razon, "Primero avisa que el cliente no sale");
    ubicaciones.guardar(repartidor.id, CERCA);
    const { datos } = await esperar();
    assert.equal(datos.esperaHasta, "2026-12-14T18:10:00.000Z");
    const visto = (await llamar("CLIENTE", ana.id, "GET", `/cliente/cuenta/pedidos/${pedido.id}`)).datos.pedido;
    assert.equal(visto.esperaHasta, datos.esperaHasta);

    avanzar(10 * MINUTO - 1);
    assert.equal((await esperar()).datos.esperaHasta, datos.esperaHasta, "repetirlo no mueve el plazo");
    assert.equal((await ausente("a-1")).razon, "Todavía no termina el tiempo de espera");
    assert.equal(await bloqueada(), false);
    avanzar(1);
    assert.equal((await ausente("a-2")).resultado, "APLICADO");
    assert.equal((await ausente("a-2")).repetido, true);

    const { ausente: marcado, impago, estado, porResolver } = await leer();
    assert.deepEqual([marcado, impago, estado, porResolver], [true, false, "CANCELADO", false]);
    assert.equal(await bloqueada(), true);
    assert.equal(await prisma.auditoria.count({ where: { accion: "BLOQUEO_AUSENTE" } }), 1);
    assert.equal((await admin("GET", "/clientes/bloqueados")).datos.clientes[0].impagos[0].ausente, true);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(push.filter((t) => /está afuera/.test(t)).length, 1);
  });

  test("con tarjeta no bloquea: queda por resolver y el administrador ve que se le esperó", async () => {
    await prisma.pedido.update({ where: { id: pedido.id }, data: { metodoPago: "TARJETA" } });
    ubicaciones.guardar(repartidor.id, CERCA);
    await esperar();
    avanzar(10 * MINUTO);
    assert.equal((await ausente("t-1")).resultado, "APLICADO");
    assert.equal(await bloqueada(), false);
    const [visto] = (await admin("GET", "/pedidos/pendientes")).datos.pedidos;
    assert.deepEqual([visto.porResolver, visto.ausente], [true, true]);
  });

  test("si el cliente sale durante la espera, se entrega como siempre", async () => {
    ubicaciones.guardar(repartidor.id, CERCA);
    await esperar();
    assert.equal((await cambio("e-1", { a: "ENTREGADO", claveEntrega: CLAVE_PRUEBA })).resultado, "APLICADO");
    assert.equal((await esperar()).status, 409);
  });

  test("uno del negocio no tiene punto: no pide ubicación. Uno ajeno no existe", async () => {
    await prisma.pedido.update({ where: { id: pedido.id }, data: { clienteId: null, origen: "NEGOCIO", destinoLatitud: null, destinoLongitud: null } });
    assert.equal((await esperar()).status, 200);
    assert.equal((await reparto("POST", "/pedidos/999/espera", {})).status, 404);
  });

  test("la espera se cambia en Reglas, de 5 a 30 minutos", async () => {
    assert.equal((await admin("PATCH", "/parametros", { minutosEsperaCliente: 4 })).status, 400);
    assert.equal((await admin("PATCH", "/parametros", { minutosEsperaCliente: 5 })).status, 200);
    ubicaciones.guardar(repartidor.id, CERCA);
    assert.equal((await esperar()).datos.esperaHasta, "2026-12-14T18:05:00.000Z");
    await admin("PATCH", "/parametros", { minutosEsperaCliente: 10 });
  });

  test("emergencia: una sola abierta aunque lo toque varias veces, con su pedido y su última ubicación", async () => {
    const primera = await reparto("POST", "/emergencia", {});
    assert.deepEqual([primera.status, primera.datos.conUbicacion], [201, false]);
    await reparto("POST", "/emergencia", CERCA);
    const { emergencias: abiertas } = (await admin("GET", "/soporte/emergencias")).datos;
    assert.equal(abiertas.length, 1);
    assert.deepEqual([abiertas[0].pedidoId, abiertas[0].ubicacion, abiertas[0].autor.id], [pedido.id, CERCA, repartidor.id]);
    assert.equal(emergencias, 2);

    await admin("POST", `/soporte/${abiertas[0].id}/resolver`, { respuesta: "Está bien" });
    assert.equal((await admin("GET", "/soporte/emergencias")).datos.emergencias.length, 0);
    await limpiar(prisma, new Date(ahora.getTime() + 29 * 24 * 60 * MINUTO));
    assert.notEqual((await prisma.reporteSoporte.findFirst()).latitud, null);
    await limpiar(prisma, new Date(ahora.getTime() + 30 * 24 * 60 * MINUTO));
    assert.equal((await prisma.reporteSoporte.findFirst()).latitud, null);
  });

  test("el repartidor recibe el punto del negocio; null si no lo ha marcado", async () => {
    const negocio = async () => (await reparto("GET", "/pedidos")).datos.pedidos[0].restaurante.ubicacion;
    assert.equal(await negocio(), null);
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: CASA });
    assert.deepEqual(await negocio(), CASA);
  });
});
