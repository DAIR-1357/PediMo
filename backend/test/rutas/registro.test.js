// Cuenta de solicitante: código por WhatsApp, contraseña y límites, sobre pedimo_test. El envío se simula.

const { test, describe, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { limpiar } = require("../../src/limpieza");
const { ErrorEnvio } = require("../../src/mensajes/whatsapp");
const { MAX_ENVIOS_TELEFONO, MAX_ENVIOS_TOTAL, MAX_INTENTOS } = require("../../src/verificacion");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo } = require("../ayudantes/baseDatos");

const TELEFONO = "7471112233";
const CLAVE = "mi clave del puesto";
const HOY = new Date("2026-12-06T18:00:00Z");
const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;

describe("registro", () => {
  let prisma;
  let reloj;
  let enviados;
  let falla;
  const servidores = [];
  let abierto;
  let cerrado;

  async function levantar(opciones) {
    const servidor = crearApp(prisma, { ahora: () => reloj, ...opciones }).listen(0);
    servidores.push(servidor);
    await new Promise((r) => servidor.once("listening", r));
    return `http://127.0.0.1:${servidor.address().port}/api`;
  }
  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    abierto = await levantar({
      enviarCodigo: async (envio) => {
        if (falla) throw falla;
        enviados.push(envio);
      },
    });
    cerrado = await levantar({});
  });
  after(async () => {
    for (const s of servidores) await new Promise((r) => s.close(r));
    if (prisma) {
      await limpiarTablas(prisma);
      await prisma.$disconnect();
    }
  });
  beforeEach(() => {
    reloj = HOY;
    enviados = [];
    falla = null;
    return limpiarTablas(prisma);
  });

  async function llamar(ruta, cuerpo, { base = abierto, token } = {}) {
    const r = await fetch(base + ruta, {
      method: cuerpo === undefined ? "GET" : "POST",
      headers: { ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  const avanzar = (ms) => {
    reloj = new Date(reloj.getTime() + ms);
  };
  async function pedirCodigo(telefono = TELEFONO) {
    const r = await llamar("/registro/codigo", { telefono });
    assert.deepEqual([r.status, r.datos], [202, { ok: true }]);
    return enviados.at(-1).codigo;
  }
  const verificar = (codigo, telefono = TELEFONO) => llamar("/registro/verificar", { telefono, codigo });
  const crear = (registro, contrasena = CLAVE) => llamar("/registro/cuenta", { registro, contrasena });
  const otroCodigo = (codigo) => (codigo === "000000" ? "000001" : "000000");

  test("código, contraseña y queda dentro; después entra con su teléfono", async () => {
    const codigo = await pedirCodigo("+52 747 111 2233");
    assert.match(codigo, /^\d{6}$/);
    assert.equal(enviados[0].telefono, TELEFONO);
    const verificado = await verificar(` ${codigo.slice(0, 3)} ${codigo.slice(3)}`);
    assert.deepEqual([verificado.status, verificado.datos.recuperada], [200, false]);
    assert.equal(await prisma.credencial.count(), 0); // falta la contraseña

    const { registro } = verificado.datos;
    assert.equal((await crear(registro, "12345678")).status, 400);
    assert.equal((await crear(registro, TELEFONO)).status, 400);
    const cuenta = await crear(registro);
    assert.deepEqual([cuenta.status, cuenta.datos.rol], [201, "SOLICITANTE"]);
    const mia = await llamar("/solicitudes/mia", undefined, { token: cuenta.datos.token });
    assert.deepEqual(mia.datos, { ok: true, telefono: TELEFONO, pideCodigo: false, solicitud: null });
    const sesion = await llamar("/sesion", { telefono: TELEFONO, secreto: CLAVE });
    assert.deepEqual([sesion.status, sesion.datos.rol, sesion.datos.id], [200, "SOLICITANTE", cuenta.datos.id]);

    // El token y el código ya se gastaron.
    assert.equal((await crear(registro, "otra clave larga")).status, 410);
    assert.equal((await verificar(codigo)).status, 400);
    const guardado = JSON.stringify([await prisma.verificacionTelefono.findMany(), await prisma.auditoria.findMany()]);
    assert.ok(![`"${codigo}"`, registro, CLAVE].some((secreto) => guardado.includes(secreto)));
  });

  test("teléfonos y códigos mal escritos: 400 sin enviar", async () => {
    for (const telefono of [undefined, "123", "0471112233", "5555555555", 7471112233]) {
      assert.equal((await llamar("/registro/codigo", { telefono })).status, 400, String(telefono));
    }
    assert.equal((await llamar("/registro/codigo", {})).status, 400);
    assert.deepEqual([enviados.length, await prisma.verificacionTelefono.count()], [0, 0]);
    await pedirCodigo();
    for (const codigo of [undefined, "", "12345", "abcdef", 123456]) assert.equal((await verificar(codigo)).status, 400);
    assert.equal((await prisma.verificacionTelefono.findFirst()).intentos, 0);
  });

  test("el código vence a los 10 minutos, es de un solo teléfono y uno nuevo anula el anterior", async () => {
    const primero = await pedirCodigo();
    assert.equal((await verificar(primero, "7479998877")).status, 400);
    avanzar(MINUTO);
    let segundo = await pedirCodigo();
    if (segundo !== primero) assert.equal((await verificar(primero)).status, 400);
    avanzar(10 * MINUTO);
    assert.equal((await verificar(segundo)).status, 400);
    segundo = await pedirCodigo();
    avanzar(10 * MINUTO - 1);
    const { registro } = (await verificar(segundo)).datos;
    avanzar(15 * MINUTO);
    assert.equal((await crear(registro)).status, 410);
    for (const malo of [undefined, "", "x", 7]) assert.equal((await crear(malo)).status, 410);
  });

  test("5 intentos por código, aunque lleguen a la vez; después ni el correcto sirve", async () => {
    const codigo = await pedirCodigo();
    const r = await Promise.all(Array.from({ length: MAX_INTENTOS + 3 }, () => verificar(otroCodigo(codigo))));
    assert.deepEqual(r.map((x) => x.status).sort(), [...Array(MAX_INTENTOS).fill(400), 429, 429, 429]);
    assert.equal((await verificar(codigo)).status, 429);
  });

  test("envíos: uno por minuto y 5 al día por teléfono; hay un tope total", async () => {
    const aLaVez = await Promise.all([1, 2].map(() => llamar("/registro/codigo", { telefono: TELEFONO })));
    assert.deepEqual(aLaVez.map((r) => r.status).sort(), [202, 429]);
    for (let i = 1; i < MAX_ENVIOS_TELEFONO; i++) {
      avanzar(MINUTO);
      await pedirCodigo();
    }
    avanzar(MINUTO);
    assert.equal((await llamar("/registro/codigo", { telefono: TELEFONO })).status, 429);
    avanzar(DIA);
    await pedirCodigo();

    await prisma.verificacionTelefono.createMany({
      data: Array.from({ length: MAX_ENVIOS_TOTAL - 1 }, (_, i) => ({ telefono: String(7_000_000_000 + i), codigoHash: "x", creadaEn: reloj, venceEn: reloj })),
    });
    const lleno = await llamar("/registro/codigo", { telefono: "7479998877" });
    assert.deepEqual([lleno.status, /Intenta mañana/.test(lleno.datos.error)], [429, true]);
    avanzar(DIA);
    await limpiar(prisma, reloj);
    assert.equal(await prisma.verificacionTelefono.count(), 0);
  });

  test("si WhatsApp falla responde 503, y el envío cuenta para los límites", async () => {
    falla = new ErrorEnvio("Meta 400, código 131026", true);
    assert.equal((await llamar("/registro/codigo", { telefono: TELEFONO })).status, 503);
    falla = null;
    assert.equal((await llamar("/registro/codigo", { telefono: TELEFONO })).status, 429);
  });

  test("con los mensajes apagados el registro está cerrado, y /api/app lo dice", async () => {
    for (const ruta of ["codigo", "verificar", "cuenta"]) {
      assert.equal((await llamar(`/registro/${ruta}`, { telefono: TELEFONO }, { base: cerrado })).status, 503);
    }
    assert.equal((await llamar("/app", undefined, { base: cerrado })).datos.registroAbierto, false);
    assert.equal((await llamar("/app")).datos.registroAbierto, true);
  });

  test("teléfono de un repartidor, negocio o administrador: solo lo sabe quien recibe el código, y nada cambia", async () => {
    const { repartidor, restaurante } = await crearPedidoEjemplo(prisma);
    const cuentas = [{ rol: "REPARTIDOR", repartidorId: repartidor.id }, { rol: "RESTAURANTE", restauranteId: restaurante.id }, { rol: "ADMINISTRADOR" }];
    for (const [i, cuenta] of cuentas.entries()) {
      const telefonoAcceso = `747999000${i}`;
      const { id } = await prisma.credencial.create({ data: { ...cuenta, telefonoAcceso, secretoHash: "intacto" } });
      const codigo = await pedirCodigo(telefonoAcceso);
      assert.equal((await verificar(otroCodigo(codigo), telefonoAcceso)).status, 400);
      const r = await verificar(codigo, telefonoAcceso);
      assert.deepEqual([r.status, r.datos.registro], [409, undefined]);
      assert.equal((await prisma.credencial.findUnique({ where: { id } })).secretoHash, "intacto");
    }
  });

  test("un solicitante que olvidó su contraseña crea otra: misma cuenta, y se cierran sus sesiones", async () => {
    const primera = await crear((await verificar(await pedirCodigo())).datos.registro);
    avanzar(MINUTO);
    const verificado = await verificar(await pedirCodigo());
    assert.equal(verificado.datos.recuperada, true);
    const segunda = await crear(verificado.datos.registro, "otra clave larga");
    assert.equal(segunda.datos.id, primera.datos.id);
    assert.equal((await llamar("/solicitudes/mia", undefined, { token: primera.datos.token })).status, 401);
    assert.equal((await llamar("/sesion", { telefono: TELEFONO, secreto: CLAVE })).status, 401);
    assert.equal((await llamar("/sesion", { telefono: TELEFONO, secreto: "otra clave larga" })).status, 200);
  });

  test("si la cuenta se aprueba mientras escribe la contraseña, no se le cambia", async () => {
    const { id } = (await crear((await verificar(await pedirCodigo())).datos.registro)).datos;
    avanzar(MINUTO);
    const { registro } = (await verificar(await pedirCodigo())).datos;
    const { repartidor } = await crearPedidoEjemplo(prisma);
    await prisma.credencial.update({ where: { id }, data: { rol: "REPARTIDOR", repartidorId: repartidor.id } });
    assert.equal((await crear(registro, "otra clave larga")).status, 409);
    assert.equal((await llamar("/sesion", { telefono: TELEFONO, secreto: CLAVE })).datos.rol, "REPARTIDOR");
  });

  test("el administrador no puede dar a otra cuenta el teléfono de un solicitante", async () => {
    await crear((await verificar(await pedirCodigo())).datos.registro);
    const { repartidor } = await crearPedidoEjemplo(prisma);
    const { Authorization } = await autorizar(prisma, "ADMINISTRADOR");
    const r = await llamar(`/admin/repartidores/${repartidor.id}/activacion`, { telefono: TELEFONO }, { token: Authorization.slice(7) });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /ya se registró para unirse/);
  });
});
