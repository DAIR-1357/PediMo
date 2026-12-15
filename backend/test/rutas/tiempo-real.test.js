// Avisos a las pantallas abiertas: quién los recibe, cuándo y qué llevan.

const { test, describe, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { setTimeout: pausa } = require("node:timers/promises");
const { crearApp } = require("../../src/app");
const { generarTokenCliente } = require("../../src/claveEntrega");
const { crearTiempoReal } = require("../../src/tiempoReal");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, CLAVE_PRUEBA } = require("../ayudantes/baseDatos");

const LATIDO = ":\n\n";
const PEDIDOS = "data: pedidos\n\n";
const DISPONIBLES = "data: disponibles\n\n";

async function esperarA(condicion, mensaje) {
  for (let i = 0; i < 200; i++) {
    if (condicion()) return;
    await pausa(10);
  }
  assert.fail(mensaje());
}

describe("tiempo real", () => {
  let prisma;
  let servidor;
  let base;
  let tiempoReal;
  let datos;
  let tokenCliente;
  let abiertas = [];

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    tiempoReal = crearTiempoReal();
    const mensajes = { modo: "simulado", problema: null };
    servidor = crearApp(prisma, { tiempoReal, mensajes }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    await new Promise((r) => servidor.close(r));
    await limpiarTablas(prisma);
    await prisma.$disconnect();
  });
  beforeEach(async () => {
    await limpiarTablas(prisma);
    datos = await crearPedidoEjemplo(prisma);
    tokenCliente = generarTokenCliente();
    await prisma.pedido.update({ where: { id: datos.pedido.id }, data: { tokenCliente } });
  });
  afterEach(async () => {
    for (const c of abiertas) c.cerrar();
    abiertas = [];
    await esperarA(() => tiempoReal.contarConexiones() === 0, () => "Quedaron conexiones registradas");
  });

  /** Abre una pantalla y acumula lo que recibe, sin el primer latido. */
  async function escuchar(ruta, headers = {}) {
    const control = new AbortController();
    const r = await fetch(base + ruta, { headers, signal: control.signal });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /^text\/event-stream/);
    assert.match(r.headers.get("cache-control"), /no-store/);
    const conexion = { texto: "", cerrar: () => control.abort() };
    abiertas.push(conexion);
    (async () => {
      for await (const parte of r.body) conexion.texto += Buffer.from(parte).toString();
    })().catch(() => {});
    await esperarA(() => conexion.texto === LATIDO, () => "No llegó el primer latido");
    conexion.texto = "";
    return conexion;
  }

  async function abrirTodas() {
    const otro = await prisma.restaurante.create({ data: { nombre: "Otro", direccion: "Centro 2", contacto: "555-0009" } });
    return {
      negocio: await escuchar("/restaurante/eventos", await autorizar(prisma, "RESTAURANTE", datos.restaurante.id)),
      ajeno: await escuchar("/restaurante/eventos", await autorizar(prisma, "RESTAURANTE", otro.id)),
      repartidor: await escuchar("/repartidor/eventos", await autorizar(prisma, "REPARTIDOR", datos.repartidor.id)),
      admin: await escuchar("/admin/eventos", await autorizar(prisma, "ADMINISTRADOR")),
      cliente: await escuchar(`/cliente/pedidos/${tokenCliente}/eventos`),
    };
  }

  /** Comprueba lo recibido exactamente por cada pantalla y lo vacía. */
  async function recibieron(pantallas, esperado) {
    const leer = () => Object.fromEntries(Object.entries(pantallas).map(([k, c]) => [k, c.texto]));
    const completo = { negocio: "", ajeno: "", repartidor: "", admin: "", cliente: "", ...esperado };
    await esperarA(() => Object.keys(completo).every((k) => leer()[k].length >= completo[k].length), () => JSON.stringify(leer()));
    await pausa(50); // por si llega algo de más
    assert.deepEqual(leer(), completo);
    for (const c of Object.values(pantallas)) c.texto = "";
  }

  async function enviar(rol, id, ruta, cuerpo = {}) {
    const r = await fetch(base + ruta, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await autorizar(prisma, rol, id)) },
      body: JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  const tomar = () => enviar("REPARTIDOR", datos.repartidor.id, `/repartidor/pedidos/${datos.pedido.id}/tomar`);
  const cambiar = async (a, extra = {}) => {
    const cambio = { idCambio: crypto.randomUUID(), pedidoId: datos.pedido.id, a, horaTelefono: new Date().toISOString(), ...extra };
    const r = await enviar("REPARTIDOR", datos.repartidor.id, "/repartidor/sincronizar", { cambios: [cambio] });
    assert.equal(r.status, 200);
    return { cambio, ...r.datos.resultados[0] };
  };
  const TODOS = { negocio: PEDIDOS, repartidor: PEDIDOS, admin: PEDIDOS, cliente: PEDIDOS };

  test("exige la sesión del rol, o un enlace vigente", async () => {
    const negocio = await autorizar(prisma, "RESTAURANTE", datos.restaurante.id);
    const repartidor = await autorizar(prisma, "REPARTIDOR", datos.repartidor.id);
    for (const [ruta, ajena] of [["/restaurante", repartidor], ["/repartidor", negocio], ["/admin", negocio]]) {
      assert.equal((await fetch(`${base}${ruta}/eventos`)).status, 401, ruta);
      assert.equal((await fetch(`${base}${ruta}/eventos`, { headers: ajena })).status, 403, ruta);
    }
    for (const token of ["corto", generarTokenCliente()]) {
      const r = await fetch(`${base}/cliente/pedidos/${token}/eventos`);
      assert.deepEqual([r.status, (await r.json()).ok], [404, false]);
    }
  });

  test("de tomar a entregar: avisa a los del pedido, sin datos, y no al negocio ajeno", async () => {
    const pantallas = await abrirTodas();
    assert.equal((await tomar()).status, 200);
    await recibieron(pantallas, { ...TODOS, repartidor: PEDIDOS + DISPONIBLES });
    assert.equal((await tomar()).status, 409);
    await recibieron(pantallas, {});

    const recogido = await cambiar("RECOGIDO");
    assert.equal(recogido.resultado, "APLICADO");
    await recibieron(pantallas, TODOS);
    // El mismo cambio reenviado, o uno no permitido, no modifica nada.
    await enviar("REPARTIDOR", datos.repartidor.id, "/repartidor/sincronizar", { cambios: [recogido.cambio] });
    await cambiar("RECOGIDO");
    await recibieron(pantallas, {});

    // Cada clave incorrecta cambia los intentos que ve el administrador.
    for (let i = 0; i < 3; i++) await cambiar("ENTREGADO", { claveEntrega: "mala" });
    const tres = PEDIDOS.repeat(3);
    await recibieron(pantallas, { negocio: tres, repartidor: tres, admin: tres, cliente: tres });
    await cambiar("ENTREGADO", { claveEntrega: CLAVE_PRUEBA }); // bloqueada
    await recibieron(pantallas, {});
    assert.equal((await enviar("ADMINISTRADOR", undefined, `/admin/pedidos/${datos.pedido.id}/desbloquear`)).status, 200);
    await recibieron(pantallas, TODOS);

    assert.equal((await cambiar("ENTREGADO", { claveEntrega: CLAVE_PRUEBA })).resultado, "APLICADO");
    await recibieron(pantallas, TODOS);
  });

  test("al llegar el aviso, el cambio ya se puede consultar", async () => {
    const cliente = await escuchar(`/cliente/pedidos/${tokenCliente}/eventos`);
    const respuesta = tomar();
    await esperarA(() => cliente.texto !== "", () => "No llegó el aviso");
    const r = await (await fetch(`${base}/cliente/pedidos/${tokenCliente}`)).json();
    assert.equal(r.pedido.estado, "ASIGNADO");
    await respuesta;
  });

  test("corregir el teléfono y cancelar avisan también al repartidor asignado", async () => {
    await tomar();
    const pantallas = await abrirTodas();
    const ruta = `/restaurante/pedidos/${datos.pedido.id}`;
    const negocio = datos.restaurante.id;
    assert.equal((await enviar("RESTAURANTE", negocio, `${ruta}/telefono`, { telefono: "7475550202" })).status, 200);
    await recibieron(pantallas, TODOS);
    assert.equal((await enviar("RESTAURANTE", negocio, `${ruta}/cancelar`, { motivo: "Sin gas" })).status, 200);
    await recibieron(pantallas, { ...TODOS, repartidor: PEDIDOS + DISPONIBLES });
    assert.equal((await enviar("RESTAURANTE", negocio, `${ruta}/cancelar`, { motivo: "Sin gas" })).status, 409);
    await recibieron(pantallas, {});
  });

  test("un pedido nuevo avisa una sola vez aunque se reenvíe el registro", async () => {
    await require("../ayudantes/reglas").sembrar(prisma);
    const producto = await prisma.productoMenu.create({ data: { restauranteId: datos.restaurante.id, nombre: "Guisado", precio: "150.00" } });
    const pantallas = await abrirTodas();
    const registro = {
      idRegistro: crypto.randomUUID(),
      dia: new Date(Date.now() - 6 * 3_600_000).toISOString().slice(0, 10),
      distanciaKm: "2",
      productos: [{ productoId: producto.id, cantidad: 1 }],
      clienteNombre: "Ana",
      clienteTelefono: "7475550101",
      clienteDireccion: "Calle 5",
    };
    const registrar = () => enviar("RESTAURANTE", datos.restaurante.id, "/restaurante/pedidos", registro);
    const r = await registrar();
    assert.equal(r.status, 201, r.datos.error);
    await recibieron(pantallas, { negocio: PEDIDOS, admin: PEDIDOS, repartidor: DISPONIBLES });
    assert.equal((await registrar()).status, 200);
    await recibieron(pantallas, {});
  });

  test("envía latidos y cierra al cumplir su duración", async () => {
    const corto = crearTiempoReal({ latidoMs: 20, duracionMs: 150 });
    const s = crearApp(prisma, { tiempoReal: corto }).listen(0);
    await new Promise((r) => s.once("listening", r));
    try {
      const r = await fetch(`http://127.0.0.1:${s.address().port}/api/cliente/pedidos/${tokenCliente}/eventos`);
      assert.match(await r.text(), /^(:\n\n){3,}$/); // termina porque el servidor cierra
      await esperarA(() => corto.contarConexiones() === 0, () => "Sigue registrada");
    } finally {
      await new Promise((r) => s.close(r));
    }
  });
});
