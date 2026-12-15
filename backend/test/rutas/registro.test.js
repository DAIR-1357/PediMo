// Cuentas nuevas con correo o Google, contraseña olvidada y teléfono de la cuenta, sobre pedimo_test. Los envíos se simulan.

const { test, describe, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { MAX_ENVIOS, MAX_INTENTOS, deCorreo, deTelefono } = require("../../src/codigos");
const { limpiar } = require("../../src/limpieza");
const { ErrorEnvio } = require("../../src/mensajes/whatsapp");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, correoVerificado, crearPedidoEjemplo } = require("../ayudantes/baseDatos");
const { GOOGLE_PRUEBA, credencialGoogle } = require("../ayudantes/google");

const CORREO = "ana@gmail.com";
const TELEFONO = "7471112233";
const CLAVE = "mi clave del puesto";
const OTRA_CLAVE = "otra clave larga";
const HOY = new Date("2026-12-06T18:00:00Z");
const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;
// Todas las pruebas salen de la misma IP y con el reloj fijo. El límite por IP se prueba en validaciones.test.js.
const SIN_LIMITE = { maximo: 1000, minutos: 1, mensaje: "" };
const SIN_LIMITE_IP = { sesion: SIN_LIMITE, codigo: SIN_LIMITE, codigoDia: SIN_LIMITE, codigoCorreo: SIN_LIMITE, codigoCorreoDia: SIN_LIMITE };

describe("registro", () => {
  let prisma;
  let reloj;
  let enviados;
  let falla;
  const servidores = [];
  let abierto;
  let cerrado;

  async function levantar(opciones) {
    const servidor = crearApp(prisma, { ahora: () => reloj, limitesIp: SIN_LIMITE_IP, ...opciones }).listen(0);
    servidores.push(servidor);
    await new Promise((r) => servidor.once("listening", r));
    return `http://127.0.0.1:${servidor.address().port}/api`;
  }
  const enviar = async (envio) => {
    if (falla) throw falla;
    enviados.push(envio);
  };
  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    abierto = await levantar({ enviarCodigo: enviar, enviarCorreo: enviar, google: GOOGLE_PRUEBA });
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
      headers: { ...(cuerpo !== undefined && { "Content-Type": "application/json" }), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  const avanzar = (ms) => {
    reloj = new Date(reloj.getTime() + ms);
  };
  async function pedirCodigo(correo = CORREO) {
    const r = await llamar("/registro/codigo", { correo });
    assert.deepEqual([r.status, r.datos], [202, { ok: true }]);
    return enviados.at(-1).codigo;
  }
  const verificar = (codigo, correo = CORREO) => llamar("/registro/verificar", { correo, codigo });
  const crear = (registro, contrasena = CLAVE) => llamar("/registro/cuenta", { registro, contrasena });
  const entrar = (secreto = CLAVE, correo = CORREO) => llamar("/sesion", { correo, secreto });
  const otroCodigo = (codigo) => (codigo === "000000" ? "000001" : "000000");
  const conGoogle = (datos = {}, extra = {}) => llamar("/sesion/google", { credencial: credencialGoogle(datos), ...extra });
  const crearSolicitante = async (correo = CORREO) => (await crear(await correoVerificado(prisma, correo))).datos;

  // --- Correo ---

  test("código, contraseña y queda dentro; después entra con su correo", async () => {
    const codigo = await pedirCodigo(" Ana@Gmail.com ");
    assert.match(codigo, /^\d{6}$/);
    assert.equal(enviados[0].correo, CORREO);
    const verificado = await verificar(` ${codigo.slice(0, 3)} ${codigo.slice(3)}`);
    assert.deepEqual([verificado.status, verificado.datos.recuperada], [200, false]);
    assert.equal(await prisma.credencial.count(), 0); // falta la contraseña

    const { registro } = verificado.datos;
    for (const mala of ["12345678", CORREO]) assert.equal((await crear(registro, mala)).status, 400);
    const cuenta = await crear(registro);
    assert.deepEqual([cuenta.status, cuenta.datos.rol], [201, "SOLICITANTE"]);
    const mia = await llamar("/solicitudes/mia", undefined, { token: cuenta.datos.token });
    assert.deepEqual(mia.datos, { ok: true, correo: CORREO, conContrasena: true, conGoogle: false, telefono: null, pideCodigo: false, solicitud: null });
    const sesion = await entrar();
    assert.deepEqual([sesion.status, sesion.datos.rol, sesion.datos.id], [200, "SOLICITANTE", cuenta.datos.id]);

    // El token y el código ya se gastaron.
    assert.equal((await crear(registro, OTRA_CLAVE)).status, 410);
    assert.equal((await verificar(codigo)).status, 400);
    const guardado = JSON.stringify([await prisma.verificacionCorreo.findMany(), await prisma.auditoria.findMany()]);
    assert.ok(![`"${codigo}"`, registro, CLAVE].some((secreto) => guardado.includes(secreto)));
  });

  test("correos y códigos mal escritos: 400 sin enviar", async () => {
    for (const correo of [undefined, "ana", "ana@correo", 5]) assert.equal((await llamar("/registro/codigo", { correo })).status, 400, String(correo));
    assert.equal((await llamar("/registro/codigo", { telefono: TELEFONO })).status, 400);
    assert.deepEqual([enviados.length, await prisma.verificacionCorreo.count()], [0, 0]);
    await pedirCodigo();
    for (const codigo of [undefined, "", "12345", "abcdef", 123456]) assert.equal((await verificar(codigo)).status, 400);
    assert.equal((await prisma.verificacionCorreo.findFirst()).intentos, 0);
  });

  test("el código vence a los 10 minutos, es de un solo correo y uno nuevo anula el anterior", async () => {
    const primero = await pedirCodigo();
    assert.equal((await verificar(primero, "beto@correo.com")).status, 400);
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

  test("envíos: uno por minuto y 5 al día por correo; hay un tope total", async () => {
    const aLaVez = await Promise.all([1, 2].map(() => llamar("/registro/codigo", { correo: CORREO })));
    assert.deepEqual(aLaVez.map((r) => r.status).sort(), [202, 429]);
    for (let i = 1; i < MAX_ENVIOS; i++) {
      avanzar(MINUTO);
      await pedirCodigo();
    }
    avanzar(MINUTO);
    assert.equal((await llamar("/registro/codigo", { correo: CORREO })).status, 429);
    avanzar(DIA);
    await pedirCodigo();

    await prisma.verificacionCorreo.createMany({
      data: Array.from({ length: deCorreo.maximoTotal - 1 }, (_, i) => ({ correo: `p${i}@correo.com`, codigoHash: "x", creadaEn: reloj, venceEn: reloj })),
    });
    const lleno = await llamar("/registro/codigo", { correo: "beto@correo.com" });
    assert.deepEqual([lleno.status, /Intenta mañana/.test(lleno.datos.error)], [429, true]);
    avanzar(DIA);
    await limpiar(prisma, reloj);
    assert.equal(await prisma.verificacionCorreo.count(), 0);
  });

  test("si el correo no sale responde 503, y el envío cuenta para los límites", async () => {
    falla = new ErrorEnvio("SMTP 550");
    assert.equal((await llamar("/registro/codigo", { correo: CORREO })).status, 503);
    falla = null;
    assert.equal((await llamar("/registro/codigo", { correo: CORREO })).status, 429);
  });

  test("sin correo ni Google el registro está cerrado, y /api/app lo dice", async () => {
    for (const ruta of ["codigo", "verificar", "cuenta"]) {
      assert.equal((await llamar(`/registro/${ruta}`, { correo: CORREO }, { base: cerrado })).status, 503);
    }
    assert.equal((await llamar("/sesion/google", { credencial: credencialGoogle() }, { base: cerrado })).status, 503);
    const leer = async (base) => {
      const { registroAbierto, correoAbierto, googleClienteId } = (await llamar("/app", undefined, { base })).datos;
      return [registroAbierto, correoAbierto, googleClienteId];
    };
    assert.deepEqual(await leer(cerrado), [false, false, null]);
    assert.deepEqual(await leer(abierto), [true, true, GOOGLE_PRUEBA.clienteId]);
  });

  // --- Contraseña olvidada ---

  test("quien olvidó su contraseña crea otra: misma cuenta, y se cierran sus sesiones", async () => {
    const primera = await crearSolicitante();
    const verificado = await verificar(await pedirCodigo());
    assert.equal(verificado.datos.recuperada, true);
    const segunda = await crear(verificado.datos.registro, OTRA_CLAVE);
    assert.equal(segunda.datos.id, primera.id);
    assert.equal((await llamar("/solicitudes/mia", undefined, { token: primera.token })).status, 401);
    assert.equal((await entrar()).status, 401);
    assert.equal((await entrar(OTRA_CLAVE)).status, 200);
  });

  test("también el repartidor y el negocio, con su rol; suspendido no entra ni cambia nada", async () => {
    const { repartidor, restaurante } = await crearPedidoEjemplo(prisma);
    const { id } = await prisma.credencial.create({ data: { rol: "REPARTIDOR", repartidorId: repartidor.id, correo: CORREO, secretoHash: "anterior" } });
    await prisma.credencial.create({ data: { rol: "RESTAURANTE", restauranteId: restaurante.id, correo: "fonda@correo.com", secretoHash: "anterior" } });
    const recuperada = await crear(await correoVerificado(prisma, CORREO));
    assert.deepEqual([recuperada.datos.rol, recuperada.datos.id], ["REPARTIDOR", repartidor.id]);
    const negocio = await crear(await correoVerificado(prisma, "fonda@correo.com"));
    assert.deepEqual([negocio.datos.rol, negocio.datos.id], ["RESTAURANTE", restaurante.id]);

    await prisma.repartidor.update({ where: { id: repartidor.id }, data: { estado: "SUSPENDIDO" } });
    await prisma.sesion.deleteMany();
    const antes = await prisma.credencial.findUnique({ where: { id } });
    assert.equal((await crear(await correoVerificado(prisma, CORREO), OTRA_CLAVE)).status, 403);
    assert.equal((await conGoogle()).status, 403);
    assert.equal((await entrar()).status, 403);
    assert.deepEqual([(await prisma.credencial.findUnique({ where: { id } })).secretoHash, await prisma.sesion.count()], [antes.secretoHash, 0]);
  });

  test("la del administrador no se recupera ni entra con Google: solo se entera quien recibe el código", async () => {
    const { id } = await prisma.credencial.create({ data: { rol: "ADMINISTRADOR", correo: CORREO, secretoHash: "intacto" } });
    const codigo = await pedirCodigo();
    assert.equal((await verificar(otroCodigo(codigo))).status, 400);
    const r = await verificar(codigo);
    assert.deepEqual([r.status, r.datos.registro], [409, undefined]);
    assert.equal((await crear(await correoVerificado(prisma, CORREO))).status, 409);
    for (const extra of [{}, { crear: true }]) assert.equal((await conGoogle({}, extra)).status, 409);
    const guardada = await prisma.credencial.findUnique({ where: { id } });
    assert.deepEqual([guardada.secretoHash, guardada.googleSub, await prisma.sesion.count()], ["intacto", null, 0]);
  });

  // --- Google ---

  test("cliente: crea su cuenta de un toque y vuelve a entrar a la misma, aunque cambie su correo en Google", async () => {
    const primera = await conGoogle({}, { como: "cliente" });
    assert.deepEqual([primera.status, primera.datos.rol], [200, "CLIENTE"]);
    const { perfil } = (await llamar("/cliente/cuenta/perfil", undefined, { token: primera.datos.token })).datos;
    assert.deepEqual([perfil.nombre, perfil.telefono, perfil.correo, perfil.conContrasena, perfil.conGoogle], ["Ana de Google", null, CORREO, false, true]);
    const segunda = await conGoogle({ correo: "nueva@gmail.com", nombre: "Otro" }, { como: "cliente" });
    assert.equal(segunda.datos.id, primera.datos.id);
    assert.equal(await prisma.cliente.count(), 1);
    assert.equal((await llamar("/sesion", { correo: CORREO, secreto: "cualquiera", como: "cliente" })).status, 401);
  });

  test("dos toques a la vez no crean dos cuentas", async () => {
    const r = await Promise.all([1, 2].map(() => conGoogle({}, { como: "cliente" })));
    assert.ok(r.some((x) => x.status === 200));
    assert.equal(await prisma.cliente.count(), 1);
  });

  test("trabajo: sin cuenta avisa, y solo la crea quien quiere unirse. La de cliente es aparte", async () => {
    await conGoogle({}, { como: "cliente" });
    const sin = await conGoogle();
    assert.equal(sin.status, 404);
    assert.equal(await prisma.credencial.count(), 1);
    const nueva = await conGoogle({}, { crear: true });
    assert.deepEqual([nueva.status, nueva.datos.rol], [200, "SOLICITANTE"]);
    assert.equal((await conGoogle()).datos.id, nueva.datos.id);
    assert.equal(await prisma.credencial.count(), 2);
  });

  test("se une a una cuenta con ese correo solo si Google responde por él, y la contraseña sigue sirviendo", async () => {
    const { id } = await crearSolicitante();
    const unida = await conGoogle();
    assert.deepEqual([unida.status, unida.datos.id], [200, id]);
    assert.equal((await entrar()).status, 200);
    assert.equal((await conGoogle({ sub: "otra-cuenta" })).status, 409); // ya tiene otro Google

    await crearSolicitante("beto@hotmail.com");
    for (const datos of [{ sub: "g2", correo: "beto@hotmail.com" }, { sub: "g3", correo: "beto@hotmail.com", email_verified: false }]) {
      const ajena = await conGoogle(datos, { crear: true });
      assert.deepEqual([ajena.status, /contraseña/.test(ajena.datos.error)], [409, true]);
    }
    assert.equal(await prisma.credencial.count({ where: { googleSub: { not: null } } }), 1);
  });

  test("si Google no responde por el correo, la cuenta nueva no lo aparta: su dueño todavía puede usarlo", async () => {
    const r = await conGoogle({ sub: "g2", correo: "beto@hotmail.com" }, { como: "cliente" });
    assert.equal(r.status, 200);
    assert.equal((await prisma.credencial.findFirst()).correo, null);
    const suya = await llamar("/registro/cliente", { registro: await correoVerificado(prisma, "beto@hotmail.com"), contrasena: CLAVE, nombre: "Beto" });
    assert.notEqual(suya.datos.id, r.datos.id);
  });

  test("renovar la sesión con Google exige la misma cuenta, y no crea ni cambia ninguna", async () => {
    const { datos } = await conGoogle({}, { como: "cliente" });
    assert.equal((await conGoogle({}, { rol: "CLIENTE", id: datos.id })).status, 200);
    const ajena = await conGoogle({ sub: "g2", correo: "beto@gmail.com" }, { rol: "CLIENTE", id: datos.id });
    assert.equal(ajena.status, 409);
    await crearSolicitante("beto@gmail.com");
    const { repartidor } = await crearPedidoEjemplo(prisma);
    await prisma.credencial.create({ data: { rol: "REPARTIDOR", repartidorId: repartidor.id, googleSub: "g9", secretoHash: null } });
    assert.equal((await conGoogle({ sub: "g2", correo: "beto@gmail.com" }, { rol: "REPARTIDOR", id: repartidor.id })).status, 409);
    assert.equal((await prisma.credencial.findFirst({ where: { correo: "beto@gmail.com" } })).googleSub, null); // tampoco la unió
    assert.equal((await conGoogle({ sub: "g9" }, { rol: "REPARTIDOR", id: repartidor.id })).datos.id, repartidor.id);
    assert.equal((await conGoogle({}, { rol: "ADMINISTRADOR", id: 1 })).status, 400);
    assert.equal(await prisma.cliente.count(), 1);
  });

  test("credencial de Google inválida: 400 y nada se crea", async () => {
    for (const credencial of [undefined, "", 5, "no es json", credencialGoogle({ sub: "" })]) {
      assert.equal((await llamar("/sesion/google", { credencial, como: "cliente" })).status, 400, String(credencial));
    }
    assert.equal(await prisma.credencial.count(), 0);
  });

  test("enlace de acceso: con Google queda dentro y el enlace se gasta", async () => {
    const { repartidor } = await crearPedidoEjemplo(prisma);
    const { Authorization } = await autorizar(prisma, "ADMINISTRADOR");
    const { token } = (await llamar(`/admin/repartidores/${repartidor.id}/activacion`, { telefono: TELEFONO }, { token: Authorization.slice(7) })).datos.activacion;
    await crearSolicitante("beto@gmail.com");
    const activar = (datos) => llamar("/sesion/activar", { token, credencialGoogle: credencialGoogle(datos) });
    assert.equal((await activar({ sub: "g2", correo: "beto@gmail.com" })).status, 409); // es de otra cuenta
    const r = await activar();
    assert.deepEqual([r.status, r.datos.rol, r.datos.id], [200, "REPARTIDOR", repartidor.id]);
    assert.equal((await activar()).status, 410);
    assert.equal((await conGoogle()).datos.id, repartidor.id);
    const guardada = await prisma.credencial.findUnique({ where: { repartidorId: repartidor.id } });
    assert.deepEqual([guardada.telefonoAcceso, guardada.correo, guardada.secretoHash], [TELEFONO, CORREO, null]);
  });

  // --- Teléfono de la cuenta ---

  async function pedirCodigoTelefono(token, telefono = TELEFONO) {
    const r = await llamar("/telefono/codigo", { telefono }, { token });
    assert.equal(r.status, 202, JSON.stringify(r.datos));
    assert.equal(enviados.at(-1).telefono, telefono);
    return enviados.at(-1).codigo;
  }
  const verificarTelefono = (token, codigo, telefono = TELEFONO) => llamar("/telefono/verificar", { telefono, codigo }, { token });

  test("teléfono: el cliente y el solicitante lo verifican con su sesión; repetirlo no es un error y cambiarlo no se puede", async () => {
    const cliente = (await conGoogle({}, { como: "cliente" })).datos;
    const codigo = await pedirCodigoTelefono(cliente.token);
    assert.equal((await verificarTelefono(cliente.token, otroCodigo(codigo))).status, 400);
    assert.deepEqual((await verificarTelefono(cliente.token, codigo)).datos, { ok: true, telefono: TELEFONO });
    assert.equal((await prisma.cliente.findUnique({ where: { id: cliente.id } })).telefono, TELEFONO);
    assert.equal((await verificarTelefono(cliente.token, codigo)).status, 400); // ya se gastó

    // El mismo número en su cuenta de trabajo.
    const solicitante = await crearSolicitante("beto@correo.com");
    avanzar(MINUTO);
    assert.equal((await verificarTelefono(solicitante.token, await pedirCodigoTelefono(solicitante.token))).status, 200);
    assert.equal((await llamar("/solicitudes/mia", undefined, { token: solicitante.token })).datos.telefono, TELEFONO);

    avanzar(MINUTO);
    assert.equal((await verificarTelefono(cliente.token, await pedirCodigoTelefono(cliente.token))).status, 200);
    const otro = await verificarTelefono(cliente.token, await pedirCodigoTelefono(cliente.token, "7479998877"), "7479998877");
    assert.deepEqual([otro.status, /soporte/.test(otro.datos.error)], [409, true]);
  });

  test("teléfono de otra cuenta: 409 solo después de escribir bien el código, y nada cambia", async () => {
    const ana = (await conGoogle({}, { como: "cliente" })).datos;
    await verificarTelefono(ana.token, await pedirCodigoTelefono(ana.token));
    avanzar(MINUTO);
    const beto = (await conGoogle({ sub: "g2", correo: "beto@gmail.com" }, { como: "cliente" })).datos;
    const codigo = await pedirCodigoTelefono(beto.token);
    assert.equal((await verificarTelefono(beto.token, otroCodigo(codigo))).status, 400);
    const r = await verificarTelefono(beto.token, codigo);
    assert.deepEqual([r.status, r.datos.error], [409, "Ese teléfono ya es de otra cuenta de Pedimo"]);
    assert.equal((await prisma.cliente.findUnique({ where: { id: beto.id } })).telefono, null);
  });

  test("teléfono: pide sesión de cliente o solicitante, un número posible y tiene su propio tope de envíos", async () => {
    assert.equal((await llamar("/telefono/codigo", { telefono: TELEFONO })).status, 401);
    const { Authorization } = await autorizar(prisma, "ADMINISTRADOR");
    assert.equal((await llamar("/telefono/codigo", { telefono: TELEFONO }, { token: Authorization.slice(7) })).status, 403);
    const { token } = await crearSolicitante();
    for (const telefono of [undefined, "123", "0471112233", "5555555555", 7471112233]) {
      assert.equal((await llamar("/telefono/codigo", { telefono }, { token })).status, 400, String(telefono));
    }
    assert.equal((await llamar("/telefono/codigo", { telefono: TELEFONO }, { token, base: cerrado })).status, 503);
    await prisma.verificacionTelefono.createMany({
      data: Array.from({ length: deTelefono.maximoTotal }, (_, i) => ({ telefono: String(7_000_000_000 + i), codigoHash: "x", creadaEn: reloj, venceEn: reloj })),
    });
    assert.equal((await llamar("/telefono/codigo", { telefono: TELEFONO }, { token })).status, 429);
    await pedirCodigo("beto@correo.com"); // los de correo siguen
  });

  test("el administrador no puede dar a otra cuenta el teléfono de un solicitante", async () => {
    const { token } = await crearSolicitante();
    await verificarTelefono(token, await pedirCodigoTelefono(token));
    const { repartidor } = await crearPedidoEjemplo(prisma);
    const { Authorization } = await autorizar(prisma, "ADMINISTRADOR");
    const r = await llamar(`/admin/repartidores/${repartidor.id}/activacion`, { telefono: TELEFONO }, { token: Authorization.slice(7) });
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /ya se registró para unirse/);
  });
});
