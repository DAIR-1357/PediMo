// Credenciales y sesiones sobre pedimo_test.

const { test, describe, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const { hashSecreto, verificarSecreto } = require("../src/secretos");
const { resumirToken, crearSesion, buscarCredencial, cerrarSesion } = require("../src/sesiones");
const { asignarCorreo } = require("../scripts/asignarCorreo");
const { guardarAdministrador } = require("../scripts/crearAdministrador");
const { crearClientePrueba, limpiarTablas, crearPedidoEjemplo } = require("./ayudantes/baseDatos");

const AHORA = new Date("2026-12-06T18:00:00.000Z");
const HORA_MS = 60 * 60 * 1000;
const CONTRASENA = "una contraseña de prueba";
const ADMIN = { correo: "admin@pedimo.mx", contrasena: CONTRASENA };

describe("credenciales y sesiones", () => {
  let prisma;
  let restaurante;
  let repartidor;

  before(() => {
    prisma = crearClientePrueba();
  });
  beforeEach(async () => {
    await limpiarTablas(prisma); // el CASCADE vacía también credenciales y sesiones
    ({ restaurante, repartidor } = await crearPedidoEjemplo(prisma));
  });
  after(async () => {
    await limpiarTablas(prisma);
    await prisma.$disconnect();
  });

  const crearCredencial = async (datos) => prisma.credencial.create({ data: { secretoHash: await hashSecreto("048213"), ...datos } });

  test("la base guarda el SHA-256 y no el token; vence a los 30 días o a las 12 horas", async () => {
    const casos = [
      [{ rol: "REPARTIDOR", repartidorId: repartidor.id }, 30 * 24],
      [{ rol: "RESTAURANTE", restauranteId: restaurante.id }, 30 * 24],
      [{ rol: "ADMINISTRADOR" }, 12],
    ];
    for (const [datos, horas] of casos) {
      const credencial = await crearCredencial(datos);
      const { token, expiraEn } = await crearSesion(prisma, credencial, AHORA);
      assert.equal(expiraEn - AHORA, horas * HORA_MS, datos.rol);
      const guardada = await prisma.sesion.findFirstOrThrow({ where: { credencialId: credencial.id } });
      assert.equal(guardada.tokenHash, resumirToken(token));
      assert.ok(!JSON.stringify(guardada).includes(token));

      const encontrada = await buscarCredencial(prisma, token, new Date(expiraEn - 1));
      assert.deepEqual(encontrada, { id: credencial.id, rol: datos.rol, repartidorId: datos.repartidorId ?? null, restauranteId: datos.restauranteId ?? null, clienteId: null, empleado: null, origen: "WEB" });
      assert.equal(await buscarCredencial(prisma, token, expiraEn), null);
      assert.equal(await buscarCredencial(prisma, guardada.tokenHash, AHORA), null); // el resumen robado no sirve
    }
  });

  test("una credencial bloqueada conserva sus sesiones; cerrar una no cierra las demás", async () => {
    const credencial = await crearCredencial({ rol: "REPARTIDOR", repartidorId: repartidor.id });
    const a = await crearSesion(prisma, credencial, AHORA);
    const b = await crearSesion(prisma, credencial, AHORA);
    await prisma.credencial.update({ where: { id: credencial.id }, data: { bloqueadaHasta: new Date(AHORA.getTime() + HORA_MS) } });
    assert.equal((await buscarCredencial(prisma, a.token, AHORA)).id, credencial.id);
    await cerrarSesion(prisma, a.token);
    assert.equal(await buscarCredencial(prisma, a.token, AHORA), null);
    assert.equal((await buscarCredencial(prisma, b.token, AHORA)).id, credencial.id);
  });

  test("crear una sesión borra las vencidas de esa credencial", async () => {
    const credencial = await crearCredencial({ rol: "ADMINISTRADOR" });
    const { expiraEn } = await crearSesion(prisma, credencial, AHORA);
    await crearSesion(prisma, credencial, expiraEn);
    assert.equal(await prisma.sesion.count(), 1);
  });

  test("la base rechaza un dueño que no corresponde al rol y dos credenciales del mismo dueño", async () => {
    const malas = [
      { rol: "REPARTIDOR" },
      { rol: "REPARTIDOR", restauranteId: restaurante.id },
      { rol: "RESTAURANTE", restauranteId: restaurante.id, repartidorId: repartidor.id },
      { rol: "ADMINISTRADOR", repartidorId: repartidor.id },
    ];
    for (const datos of malas) await assert.rejects(crearCredencial(datos), /credenciales_dueno_segun_rol/);
    await crearCredencial({ rol: "REPARTIDOR", repartidorId: repartidor.id });
    await assert.rejects(crearCredencial({ rol: "REPARTIDOR", repartidorId: repartidor.id }), { code: "P2002" });
  });

  test("la base rechaza un ámbito que no es el del rol, un correo con mayúsculas y al administrador con Google", async () => {
    const cliente = await prisma.cliente.create({ data: { nombre: "Ana" } });
    await assert.rejects(crearCredencial({ rol: "CLIENTE", clienteId: cliente.id }), /credenciales_ambito_segun_rol/);
    await assert.rejects(crearCredencial({ rol: "SOLICITANTE", ambito: "CLIENTE" }), /credenciales_ambito_segun_rol/);
    await assert.rejects(crearCredencial({ rol: "SOLICITANTE", correo: "Ana@correo.com" }), /credenciales_correo_minusculas/);
    await assert.rejects(crearCredencial({ rol: "ADMINISTRADOR", googleSub: "1" }), /credenciales_administrador_sin_google/);
    await crearCredencial({ rol: "CLIENTE", ambito: "CLIENTE", clienteId: cliente.id }); // sin teléfono
  });

  test("asignar-correo: una cuenta que entraba con teléfono recibe su correo y conserva su contraseña", async () => {
    const { id, secretoHash } = await crearCredencial({ rol: "REPARTIDOR", repartidorId: repartidor.id, telefonoAcceso: "7470000001" });
    await assert.rejects(asignarCorreo(prisma, "7470000002", "ana@correo.com"), /No hay ninguna cuenta/);
    assert.deepEqual(await asignarCorreo(prisma, "747 000 0001", "Ana@correo.com"), ["REPARTIDOR"]);
    const cambiada = await prisma.credencial.findUnique({ where: { id } });
    assert.deepEqual([cambiada.correo, cambiada.secretoHash], ["ana@correo.com", secretoHash]);
  });

  test("administrador: uno solo aunque se cree dos veces a la vez; cambiar la contraseña cierra sus sesiones", async () => {
    await assert.rejects(guardarAdministrador(prisma, ADMIN, { cambiar: true }), /Todavía no hay administrador/);
    const intentos = await Promise.allSettled([guardarAdministrador(prisma, ADMIN), guardarAdministrador(prisma, ADMIN)]);
    assert.deepEqual(intentos.map((i) => i.status).sort(), ["fulfilled", "rejected"]);
    const credencial = await prisma.credencial.findFirstOrThrow({ where: { rol: "ADMINISTRADOR" } });
    assert.equal(await verificarSecreto(CONTRASENA, credencial.secretoHash), true);

    const { token } = await crearSesion(prisma, credencial, AHORA);
    const nueva = "otra contraseña distinta";
    await crearCredencial({ rol: "REPARTIDOR", repartidorId: repartidor.id, correo: "ana@correo.com" });
    await assert.rejects(
      guardarAdministrador(prisma, { correo: "ana@correo.com", contrasena: nueva }, { cambiar: true }),
      /Con ese correo ya entra otra cuenta/
    );
    await assert.rejects(guardarAdministrador(prisma, { correo: "123", contrasena: nueva }, { cambiar: true }), /no es válido/);
    assert.equal(await guardarAdministrador(prisma, { correo: " Nuevo@Pedimo.mx ", contrasena: nueva }, { cambiar: true }), "cambiado");
    assert.equal(await buscarCredencial(prisma, token, AHORA), null);
    const cambiada = await prisma.credencial.findFirstOrThrow({ where: { rol: "ADMINISTRADOR" } });
    assert.equal(cambiada.correo, "nuevo@pedimo.mx");
    assert.equal(await verificarSecreto(nueva, cambiada.secretoHash), true);
    assert.equal(await verificarSecreto(CONTRASENA, cambiada.secretoHash), false);

    const auditoria = JSON.stringify(await prisma.auditoria.findMany());
    for (const dato of [CONTRASENA, nueva, "scrypt"]) assert.ok(!auditoria.includes(dato));
  });
});
