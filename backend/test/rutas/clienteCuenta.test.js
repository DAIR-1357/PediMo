// Cuenta del cliente de la app: registro con código por WhatsApp, sesión, perfil y direcciones. El envío se simula.

const { test, describe, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar } = require("../ayudantes/baseDatos");

const TELEFONO = "7471112233";
const CLAVE = "mi clave de cliente";
const UBICACION = { latitud: 17.666, longitud: -99.38 };

describe("cuenta del cliente en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let enviados;
  let reloj;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    servidor = crearApp(prisma, { ahora: () => reloj, enviarCodigo: async (envio) => enviados.push(envio) }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(() => {
    reloj = new Date("2026-12-14T18:00:00Z");
    enviados = [];
    return limpiarTablas(prisma);
  });

  async function llamar(ruta, cuerpo, { token, encabezados = {}, metodo } = {}) {
    const r = await fetch(base + ruta, {
      method: metodo ?? (cuerpo === undefined ? "GET" : "POST"),
      headers: {
        ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...encabezados,
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }

  async function registrar({ telefono = TELEFONO, nombre = "Ana López", contrasena = CLAVE } = {}) {
    await llamar("/registro/codigo", { telefono });
    const codigo = enviados.at(-1).codigo;
    const verificado = await llamar("/registro/verificar", { telefono, codigo, para: "cliente" });
    assert.equal(verificado.status, 200);
    return { verificado, cuenta: await llamar("/registro/cliente", { registro: verificado.datos.registro, contrasena, nombre }) };
  }

  test("se registra, queda dentro y después entra con como: cliente", async () => {
    const { verificado, cuenta } = await registrar();
    assert.equal(verificado.datos.recuperada, false);
    assert.equal(cuenta.status, 201);
    assert.equal(cuenta.datos.rol, "CLIENTE");
    const perfil = await llamar("/cliente/cuenta/perfil", undefined, { token: cuenta.datos.token });
    assert.deepEqual(perfil.datos.perfil, { id: cuenta.datos.id, nombre: "Ana López", telefono: TELEFONO, bloqueadoPorImpago: false, saldoCentavos: 0 });

    const sesion = await llamar("/sesion", { telefono: TELEFONO, secreto: CLAVE, como: "cliente" });
    assert.deepEqual([sesion.status, sesion.datos.rol, sesion.datos.id], [200, "CLIENTE", cuenta.datos.id]);
    // Sin como, busca solo cuentas de repartidor, negocio o administrador: la app vieja no cambia.
    assert.equal((await llamar("/sesion", { telefono: TELEFONO, secreto: CLAVE })).status, 401);
    assert.equal((await llamar("/sesion", { telefono: TELEFONO, secreto: CLAVE, como: "otro" })).status, 400);
  });

  test("el dueño de un negocio también puede ser cliente con su mismo teléfono", async () => {
    const negocio = await prisma.restaurante.create({ data: { nombre: "Fonda", direccion: "Centro", contacto: "Yo" } });
    await prisma.credencial.create({ data: { rol: "RESTAURANTE", restauranteId: negocio.id, telefonoAcceso: TELEFONO, secretoHash: "x" } });
    // El registro de solicitante lo rechaza, el de cliente no.
    await llamar("/registro/codigo", { telefono: TELEFONO });
    assert.equal((await llamar("/registro/verificar", { telefono: TELEFONO, codigo: enviados.at(-1).codigo })).status, 409);
    const { cuenta } = await registrar();
    assert.equal(cuenta.status, 201);
    assert.equal(await prisma.credencial.count({ where: { OR: [{ telefonoAcceso: TELEFONO }, { telefonoCliente: TELEFONO }] } }), 2);
  });

  test("volver a registrarse con el mismo teléfono cambia la contraseña y conserva la cuenta", async () => {
    const primera = await registrar();
    reloj = new Date(reloj.getTime() + 2 * 60_000); // espera entre códigos
    const { verificado, cuenta } = await registrar({ contrasena: "otra clave nueva", nombre: "Ignorado" });
    assert.equal(verificado.datos.recuperada, true);
    assert.equal(cuenta.datos.id, primera.cuenta.datos.id);
    assert.equal((await llamar("/cliente/cuenta/perfil", undefined, { token: primera.cuenta.datos.token })).status, 401, "cierra las otras sesiones");
    const perfil = await llamar("/cliente/cuenta/perfil", undefined, { token: cuenta.datos.token });
    assert.equal(perfil.datos.perfil.nombre, "Ana López");
    assert.equal(await prisma.cliente.count(), 1);
  });

  test("sin nombre no crea la cuenta y el código sigue sirviendo", async () => {
    await llamar("/registro/codigo", { telefono: TELEFONO });
    const v = await llamar("/registro/verificar", { telefono: TELEFONO, codigo: enviados.at(-1).codigo, para: "cliente" });
    assert.equal((await llamar("/registro/cliente", { registro: v.datos.registro, contrasena: CLAVE })).status, 400);
    assert.equal((await llamar("/registro/cliente", { registro: v.datos.registro, contrasena: CLAVE, nombre: "Ana" })).status, 201);
    assert.equal((await llamar("/registro/cliente", { registro: "inventado", contrasena: CLAVE, nombre: "Ana" })).status, 410);
  });

  test("otros roles no entran a la cuenta de cliente; un cliente suspendido tampoco", async () => {
    const negocio = await prisma.restaurante.create({ data: { nombre: "Fonda", direccion: "Centro", contacto: "Yo" } });
    const comoNegocio = await autorizar(prisma, "RESTAURANTE", negocio.id);
    assert.equal((await llamar("/cliente/cuenta/perfil", undefined, { encabezados: comoNegocio })).status, 403);
    assert.equal((await llamar("/cliente/cuenta/perfil")).status, 401);
    const cliente = await prisma.cliente.create({ data: { nombre: "Beto", telefono: "7470000001", estado: "SUSPENDIDO" } });
    assert.equal((await llamar("/cliente/cuenta/perfil", undefined, { encabezados: await autorizar(prisma, "CLIENTE", cliente.id) })).status, 403);
  });

  test("direcciones: la primera es predeterminada, solo hay una, y cada cliente ve las suyas", async () => {
    const ana = await prisma.cliente.create({ data: { nombre: "Ana", telefono: "7470000001" } });
    const beto = await prisma.cliente.create({ data: { nombre: "Beto", telefono: "7470000002" } });
    const comoAna = { encabezados: await autorizar(prisma, "CLIENTE", ana.id) };
    const comoBeto = { encabezados: await autorizar(prisma, "CLIENTE", beto.id) };

    const casa = await llamar("/cliente/cuenta/direcciones", { etiqueta: "Casa", direccion: "Calle 1", referencias: "Portón verde", ubicacion: UBICACION }, comoAna);
    assert.equal(casa.status, 201);
    assert.deepEqual(casa.datos.direccion, {
      id: casa.datos.direccion.id, etiqueta: "Casa", direccion: "Calle 1", referencias: "Portón verde", ubicacion: UBICACION, predeterminada: true,
    });
    const trabajo = await llamar("/cliente/cuenta/direcciones", { etiqueta: "Trabajo", direccion: "Calle 2", ubicacion: UBICACION, predeterminada: true }, comoAna);
    const lista = await llamar("/cliente/cuenta/direcciones", undefined, comoAna);
    assert.deepEqual(lista.datos.direcciones.map((d) => [d.etiqueta, d.predeterminada]), [["Trabajo", true], ["Casa", false]]);

    assert.deepEqual((await llamar("/cliente/cuenta/direcciones", undefined, comoBeto)).datos.direcciones, []);
    const ajena = await llamar(`/cliente/cuenta/direcciones/${casa.datos.direccion.id}`, { etiqueta: "Mía" }, { ...comoBeto, metodo: "PATCH" });
    assert.equal(ajena.status, 404);

    // Borrar la predeterminada pasa la marca a otra.
    await llamar(`/cliente/cuenta/direcciones/${trabajo.datos.direccion.id}`, undefined, { ...comoAna, metodo: "DELETE" });
    const quedan = await llamar("/cliente/cuenta/direcciones", undefined, comoAna);
    assert.deepEqual(quedan.datos.direcciones.map((d) => [d.etiqueta, d.predeterminada]), [["Casa", true]]);
  });

  test("direcciones inválidas: 400", async () => {
    const ana = await prisma.cliente.create({ data: { nombre: "Ana", telefono: "7470000001" } });
    const comoAna = { encabezados: await autorizar(prisma, "CLIENTE", ana.id) };
    assert.equal((await llamar("/cliente/cuenta/direcciones", { etiqueta: "Casa", direccion: "Calle 1" }, comoAna)).status, 400);
    assert.equal((await llamar("/cliente/cuenta/direcciones", { etiqueta: "Casa", direccion: "Calle 1", ubicacion: { latitud: 40, longitud: 2 } }, comoAna)).status, 400);
    assert.equal((await llamar("/cliente/cuenta/direcciones", { direccion: "Calle 1", ubicacion: UBICACION }, comoAna)).status, 400);
    assert.equal((await llamar("/cliente/cuenta/perfil", { nombre: "" }, { ...comoAna, metodo: "PATCH" })).status, 400);
    assert.equal((await llamar("/cliente/cuenta/perfil", { nombre: "Ana María" }, { ...comoAna, metodo: "PATCH" })).datos.perfil.nombre, "Ana María");
  });
});
