// Inicio de sesión, bloqueo por intentos fallidos y enlace para crear la contraseña.
// Una conexión que falla FALLOS_POR_CONEXION veces ya no puede probar con esa cuenta, pero los demás sí: si no, cualquiera que sepa
// un correo dejaría fuera a su dueño. La cuenta completa solo se bloquea a los MAX_FALLOS, desde varias conexiones.
// Entrar con Google, crear la cuenta y recuperar la contraseña están en verificacion.js.

const crypto = require("node:crypto");
const { gastarRegistro, leerRegistro } = require("./codigos");
const { leerContrasena } = require("./contrasenas");
const { ErrorEntrada } = require("./entrada");
const { crearContador, llaveDe } = require("./limiteIp");
const { hashSecreto, verificarSecreto } = require("./secretos");
const { crearSesion, generarToken, resumirToken } = require("./sesiones");

const MAX_FALLOS = 20;
const MINUTOS_BLOQUEO = 15;
const BLOQUEO_MS = MINUTOS_BLOQUEO * 60 * 1000;
const FALLOS_POR_CONEXION = 5;
const VIGENCIA_ENLACE_MS = 48 * 60 * 60 * 1000;
const VIGENCIA_CONFIRMACION_MS = 5 * 60 * 1000;

const INCLUIR_DUENO = {
  repartidor: { select: { estado: true } },
  restaurante: { select: { estado: true } },
  cliente: { select: { estado: true } },
  empleado: { select: { restauranteId: true, restaurante: { select: { estado: true } } } },
};

const errorDatos = () => new ErrorEntrada("Los datos de acceso no son correctos", 401);

let hashAlAzar;

/** Hash de un secreto que nadie conoce: ninguna contraseña coincide con él. */
function hashInservible() {
  hashAlAzar ??= hashSecreto(crypto.randomBytes(32).toString("hex"));
  return hashAlAzar;
}

/** Rechaza sin comparar el secreto real, pero tarda lo mismo: no revela si la credencial existe o está bloqueada. */
async function rechazarSinComparar(secreto) {
  await verificarSecreto(secreto, await hashInservible());
  throw errorDatos();
}

/** Bloquea la fila y la devuelve al día, o null si ya no existe. */
async function bloquearCredencial(tx, id) {
  await tx.$queryRaw`SELECT id FROM credenciales WHERE id = ${id} FOR UPDATE`;
  return tx.credencial.findUnique({ where: { id }, include: INCLUIR_DUENO });
}

/**
 * Cuenta el intento como fallido antes de comparar el secreto; si resulta correcto, la cuenta vuelve a cero.
 * Así, muchos intentos a la vez no pasan del límite. El último deja puesto el bloqueo.
 * @returns la credencial, o null si está bloqueada o ya no existe
 */
function reservarIntento(prisma, id, ahora) {
  return prisma.$transaction(async (tx) => {
    const credencial = await bloquearCredencial(tx, id);
    if (!credencial) return null;
    const { bloqueadaHasta } = credencial;
    if (bloqueadaHasta && bloqueadaHasta > ahora) return null;
    const intentosFallidos = (bloqueadaHasta ? 0 : credencial.intentosFallidos) + 1;
    await tx.credencial.update({
      where: { id },
      data: { intentosFallidos, bloqueadaHasta: intentosFallidos >= MAX_FALLOS ? new Date(ahora.getTime() + BLOQUEO_MS) : null },
    });
    return credencial;
  });
}

/**
 * Intentos de cada conexión con cada cuenta. En memoria, como los demás límites por IP. Uno por servidor: lo crea rutas/sesion.js.
 * La llave lleva el hash de la contraseña: al cambiarla se empieza de cero.
 */
function crearIntentosConexion() {
  const contador = crearContador({ maximo: FALLOS_POR_CONEXION, minutos: MINUTOS_BLOQUEO });
  const llave = (ip, { id, secretoHash }) => `${llaveDe(ip)}|${id}|${secretoHash}`;
  return {
    /** @returns false si esa conexión ya no puede probar con esa cuenta */
    reservar: (ip, credencial, ahora) => contador.contar(llave(ip, credencial), ahora) !== null,
    olvidar: (ip, credencial) => contador.olvidar(llave(ip, credencial)),
  };
}

/**
 * Crea la sesión de una credencial que ya demostró ser suya. @param credencial lo que devuelve bloquearCredencial()
 * @returns { token, expiraEn, rol, id }; ver iniciarSesion. Lanza 403 si su cuenta está suspendida o dada de baja
 */
async function abrirSesion(tx, credencial, ahora, origen = "WEB") {
  const persona = credencial.repartidor ?? credencial.restaurante ?? credencial.cliente ?? credencial.empleado?.restaurante;
  if (persona && persona.estado !== "ACTIVO") throw new ErrorEntrada("Cuenta suspendida o dada de baja", 403);
  const { rol, repartidorId, restauranteId, clienteId, empleadoId, empleado } = credencial;
  const sesion = await crearSesion(tx, credencial, ahora, origen);
  if (empleado) return { ...sesion, rol: "RESTAURANTE", id: empleado.restauranteId, empleadoId };
  return { ...sesion, rol, id: rol === "SOLICITANTE" ? credencial.id : (repartidorId ?? restauranteId ?? clienteId) };
}

/**
 * @param dueno { ambito, correo } | { rol, repartidorId } | { rol, restauranteId } | { rol, clienteId } | { rol, empleadoId }
 * @param conexion { ip, intentos }: intentos, de crearIntentosConexion()
 * @param origen "WEB" | "APP"
 * @returns { token, expiraEn, rol, id }; un empleado recibe el rol y el id de su negocio, y además empleadoId. id es null para el administrador y el de la credencial para un solicitante.
 * Lanza ErrorEntrada: 401 (mismo error para correo, id, secreto o bloqueo, y si solo entra con Google) o 403.
 */
async function iniciarSesion(prisma, dueno, secreto, ahora, { ip, intentos }, origen = "WEB") {
  const encontrada = await prisma.credencial.findFirst({ where: dueno, select: { id: true, secretoHash: true } });
  const puedeProbar = encontrada !== null && encontrada.secretoHash !== null && intentos.reservar(ip, encontrada, ahora);
  const reservada = puedeProbar && (await reservarIntento(prisma, encontrada.id, ahora));
  if (!reservada) return rechazarSinComparar(secreto);

  const { id, secretoHash } = reservada;
  if (secretoHash === null || !(await verificarSecreto(secreto, secretoHash))) throw errorDatos();
  intentos.olvidar(ip, { id, secretoHash });

  return prisma.$transaction(async (tx) => {
    const credencial = await bloquearCredencial(tx, id);
    // La contraseña pudo cambiar mientras se comparaba: la anterior ya no debe abrir sesión.
    if (credencial?.secretoHash !== secretoHash) throw errorDatos();
    await tx.credencial.update({ where: { id }, data: { intentosFallidos: 0, bloqueadaHasta: null } });
    // El error se devuelve, no se lanza: así el reinicio de la cuenta sí se guarda.
    return abrirSesion(tx, credencial, ahora, origen).catch((error) => {
      if (error instanceof ErrorEntrada) return error;
      throw error;
    });
  }).then((sesion) => {
    if (sesion instanceof ErrorEntrada) throw sesion;
    return sesion;
  });
}

/** Cómo entra esa cuenta, para pedirle lo que tenga al confirmar. @returns { correo, conContrasena, conGoogle } */
async function formasDeEntrar(prisma, dueno) {
  const credencial = await prisma.credencial.findFirst({ where: dueno, select: { correo: true, secretoHash: true, googleSub: true } });
  return { correo: credencial?.correo ?? null, conContrasena: Boolean(credencial?.secretoHash), conGoogle: Boolean(credencial?.googleSub) };
}

// Aparte de los de entrar: quien ya entró y se equivoca no cierra el acceso de la cuenta, ni al revés.
const confirmaciones = crearContador({ maximo: FALLOS_POR_CONEXION, minutos: MINUTOS_BLOQUEO });

/**
 * Comprueba que quien ya entró es el dueño de la cuenta, antes de algo que no se deshace: con su contraseña, o eligiendo
 * otra vez su cuenta de Google (quien solo usa Google no tiene contraseña).
 * Nunca responde 401: las pantallas lo tomarían como una sesión vencida.
 * @param prueba { contrasena } o { credencialGoogle }
 */
async function confirmarIdentidad(prisma, google, dueno, { contrasena: secreto, credencialGoogle }, ahora) {
  if (credencialGoogle !== undefined) {
    if (!google) throw new ErrorEntrada("Por ahora no se puede confirmar con Google", 503);
    const { sub, emitidaEn } = await google.verificar(credencialGoogle);
    const propia = await prisma.credencial.findFirst({ where: dueno, select: { googleSub: true } });
    if (!propia || propia.googleSub !== sub) throw new ErrorEntrada("Esa no es la cuenta de Google con la que entras");
    if (ahora - emitidaEn > VIGENCIA_CONFIRMACION_MS) throw new ErrorEntrada("Pasó mucho tiempo. Elige otra vez tu cuenta de Google");
    return;
  }
  if (typeof secreto !== "string" || secreto === "" || secreto.length > 200) throw new ErrorEntrada("Escribe tu contraseña");
  const credencial = await prisma.credencial.findFirst({ where: dueno, select: { secretoHash: true } });
  if (!credencial?.secretoHash) throw new ErrorEntrada("La contraseña no es correcta");
  const { secretoHash } = credencial;
  if (confirmaciones.contar(secretoHash, ahora) === null) throw new ErrorEntrada("Hubo muchos intentos. Espera 15 minutos e intenta otra vez", 429);
  if (!(await verificarSecreto(secreto, secretoHash))) throw new ErrorEntrada("La contraseña no es correcta");
  confirmaciones.olvidar(secretoHash);
}

/** "repartidor número 2", "negocio número 1" o "administrador" */
function nombrarCuenta({ repartidorId, restauranteId, empleado }) {
  if (repartidorId) return `repartidor número ${repartidorId}`;
  if (empleado) return `empleado del negocio número ${empleado.restauranteId}`;
  return restauranteId ? `negocio número ${restauranteId}` : "administrador";
}

/** Lanza 409 si el teléfono ya es de otra cuenta de trabajo, de cualquier rol. */
async function rechazarTelefonoRepetido(tx, telefonoAcceso, { repartidorId = null, restauranteId = null, empleadoId = null }) {
  const otra = await tx.credencial.findUnique({ where: { telefonoAcceso }, include: { empleado: true } });
  // El dueño de un negocio no tiene por qué saber de quién es la otra cuenta.
  if (empleadoId !== null) {
    if (!otra || otra.empleadoId === empleadoId) return;
    throw new ErrorEntrada("Ese teléfono ya es de otra cuenta de Pedimo. Usa otro", 409);
  }
  if (otra?.rol === "SOLICITANTE") {
    throw new ErrorEntrada("Con ese teléfono alguien ya se registró para unirse. Pide que envíe su solicitud y apruébala ahí", 409);
  }
  if (!otra || (!otra.empleado && otra.repartidorId === repartidorId && otra.restauranteId === restauranteId)) return;
  throw new ErrorEntrada(`Ese teléfono ya es del ${nombrarCuenta(otra)}`, 409);
}

/** Dos cuentas pueden tomar el mismo teléfono, correo o Google a la vez; la base deja pasar una y la otra recibe 409. */
async function conCuentaUnica(accion) {
  try {
    return await accion();
  } catch (error) {
    if (error.code !== "P2002") throw error;
    const campos = [].concat(error.meta?.target ?? []).join();
    if (campos.includes("googleSub")) throw new ErrorEntrada("Esa cuenta de Google ya entra a otra cuenta de Pedimo", 409);
    if (campos.includes("correo")) throw new ErrorEntrada("Con ese correo ya entra otra cuenta de Pedimo. Usa otro", 409);
    throw new ErrorEntrada("Ese teléfono ya es de otra cuenta de Pedimo", 409);
  }
}

/**
 * Crea la credencial o cambia su teléfono, y prepara el enlace para elegir con qué correo o cuenta de Google entra.
 * El acceso y el enlace anteriores dejan de servir, y se cierran las sesiones.
 * @returns { token, telefono, venceEn }; única vez que el token sale en claro
 */
async function prepararActivacion(tx, { rol, ...dueno }, telefonoAcceso, ahora) {
  await rechazarTelefonoRepetido(tx, telefonoAcceso, dueno);
  const token = generarToken();
  const activacionVence = new Date(ahora.getTime() + VIGENCIA_ENLACE_MS);
  const datos = { telefonoAcceso, correo: null, googleSub: null, secretoHash: null, activacionHash: resumirToken(token), activacionVence };
  const { id } = await tx.credencial.upsert({
    where: dueno,
    create: { rol, ...dueno, ...datos },
    update: { ...datos, intentosFallidos: 0, bloqueadaHasta: null },
  });
  await tx.sesion.deleteMany({ where: { credencialId: id } });
  return { token, telefono: telefonoAcceso, venceEn: activacionVence };
}

/**
 * Guarda con qué entra quien abrió el enlace, lo gasta e inicia sesión.
 * @param datos token del enlace y, además, { credencialGoogle } o { registro, contrasena }: registro es el de su correo verificado
 * @returns como iniciarSesion. Lanza 410 con el mismo mensaje si el enlace no existe, ya se usó o venció.
 */
async function activar(prisma, google, { token, registro, contrasena, credencialGoogle, origen }, ahora) {
  const errorEnlace = () => new ErrorEntrada("Este enlace ya no sirve. Pide que te envíen otro", 410);
  if (typeof token !== "string" || token === "") throw errorEnlace();
  const activacionHash = resumirToken(token);
  const vigente = (c) => c?.activacionHash === activacionHash && c.activacionVence > ahora;

  const encontrada = await prisma.credencial.findUnique({ where: { activacionHash } });
  if (!vigente(encontrada)) throw errorEnlace();
  const { id, rol, repartidorId, restauranteId, empleadoId, telefonoAcceso } = encontrada;
  let acceso;
  let verificacion = null;
  if (credencialGoogle !== undefined) {
    if (!google) throw new ErrorEntrada("Por ahora no se puede entrar con Google", 503);
    const { sub, correo } = await google.verificar(credencialGoogle);
    acceso = { googleSub: sub, correo };
  } else {
    verificacion = await leerRegistro(prisma, registro, ahora);
    const { correo } = verificacion;
    acceso = { correo, secretoHash: await hashSecreto(leerContrasena(contrasena, { correo, telefono: telefonoAcceso })) };
  }

  return conCuentaUnica(() => prisma.$transaction(async (tx) => {
    // Otro envío pudo gastarlo, o el administrador generar uno nuevo, mientras se calculaba el hash.
    const credencial = await bloquearCredencial(tx, id);
    if (!vigente(credencial)) throw errorEnlace();
    if (verificacion !== null) await gastarRegistro(tx, verificacion, ahora);
    await tx.credencial.update({
      where: { id },
      data: { ...acceso, activacionHash: null, activacionVence: null, intentosFallidos: 0, bloqueadaHasta: null },
    });
    const entidadId = String(repartidorId ?? restauranteId ?? empleadoId);
    await tx.auditoria.create({
      data: {
        entidad: { REPARTIDOR: "Repartidor", RESTAURANTE: "Restaurante", EMPLEADO: "Empleado" }[rol],
        entidadId,
        accion: verificacion === null ? "GOOGLE AGREGADO" : "CONTRASEÑA CREADA",
        usuario: `${rol.toLowerCase()}:${entidadId}`,
      },
    });
    return abrirSesion(tx, credencial, ahora, origen);
  }));
}

module.exports = {
  crearIntentosConexion, iniciarSesion, abrirSesion, formasDeEntrar, confirmarIdentidad, activar, prepararActivacion, conCuentaUnica, bloquearCredencial, rechazarTelefonoRepetido,
};
