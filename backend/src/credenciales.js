// Inicio de sesión, bloqueo por intentos fallidos y enlace para crear la contraseña.
// Los PIN de 6 dígitos que se entregaron antes siguen sirviendo hasta que se envíe un enlace a esa cuenta.

const crypto = require("node:crypto");
const { leerContrasena } = require("./contrasenas");
const { ErrorEntrada } = require("./entrada");
const { hashSecreto, verificarSecreto } = require("./secretos");
const { crearSesion, generarToken, resumirToken } = require("./sesiones");

const MAX_FALLOS = 5;
const BLOQUEO_MS = 15 * 60 * 1000;
const VIGENCIA_ENLACE_MS = 48 * 60 * 60 * 1000;

const INCLUIR_DUENO = {
  repartidor: { select: { estado: true } },
  restaurante: { select: { estado: true } },
  cliente: { select: { estado: true } },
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
 * Así, muchos intentos a la vez no pasan del límite. El quinto deja puesto el bloqueo.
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
 * @param dueno { telefonoAcceso } | { telefonoCliente } | { rol, repartidorId } | { rol, restauranteId } | { rol, clienteId }
 * @param origen "WEB" | "APP"
 * @returns { token, expiraEn, rol, id }; id es null para el administrador y el de la credencial para un solicitante.
 * Lanza ErrorEntrada: 401 (mismo error para teléfono, id, secreto o bloqueo) o 403.
 */
async function iniciarSesion(prisma, dueno, secreto, ahora, origen = "WEB") {
  const encontrada = await prisma.credencial.findFirst({ where: dueno, select: { id: true } });
  const reservada = encontrada && (await reservarIntento(prisma, encontrada.id, ahora));
  if (!reservada) return rechazarSinComparar(secreto);

  const { id, secretoHash } = reservada;
  if (!(await verificarSecreto(secreto, secretoHash))) throw errorDatos();

  return prisma.$transaction(async (tx) => {
    const credencial = await bloquearCredencial(tx, id);
    // La contraseña pudo cambiar mientras se comparaba: la anterior ya no debe abrir sesión.
    if (credencial?.secretoHash !== secretoHash) throw errorDatos();
    await tx.credencial.update({ where: { id }, data: { intentosFallidos: 0, bloqueadaHasta: null } });
    const persona = credencial.repartidor ?? credencial.restaurante ?? credencial.cliente;
    if (persona && persona.estado !== "ACTIVO") return null;
    const { rol, repartidorId, restauranteId, clienteId } = credencial;
    const duenoId = rol === "SOLICITANTE" ? id : (repartidorId ?? restauranteId ?? clienteId);
    return { ...(await crearSesion(tx, credencial, ahora, origen)), rol, id: duenoId };
  }).then((sesion) => {
    // Fuera de la transacción, para que el reinicio de la cuenta sí se guarde.
    if (!sesion) throw new ErrorEntrada("Cuenta suspendida o dada de baja", 403);
    return sesion;
  });
}

/** "repartidor número 2", "negocio número 1" o "administrador" */
function nombrarCuenta({ repartidorId, restauranteId }) {
  if (repartidorId) return `repartidor número ${repartidorId}`;
  return restauranteId ? `negocio número ${restauranteId}` : "administrador";
}

/** Lanza 409 si el teléfono ya abre otra cuenta, de cualquier rol. */
async function rechazarTelefonoRepetido(tx, telefonoAcceso, { repartidorId = null, restauranteId = null }) {
  const otra = await tx.credencial.findUnique({ where: { telefonoAcceso } });
  if (otra?.rol === "SOLICITANTE") {
    throw new ErrorEntrada("Con ese teléfono alguien ya se registró para unirse. Pide que envíe su solicitud y apruébala ahí", 409);
  }
  if (!otra || (otra.repartidorId === repartidorId && otra.restauranteId === restauranteId)) return;
  throw new ErrorEntrada(`Con ese teléfono ya entra el ${nombrarCuenta(otra)}`, 409);
}

/** Dos cuentas pueden tomar el mismo teléfono a la vez; la base deja pasar una y la otra recibe 409. */
async function conTelefonoUnico(accion) {
  try {
    return await accion();
  } catch (error) {
    if (error.code === "P2002") throw new ErrorEntrada("Con ese teléfono ya entra otra cuenta", 409);
    throw error;
  }
}

/**
 * Crea la credencial o cambia su teléfono, y prepara el enlace para crear la contraseña.
 * El acceso y el enlace anteriores dejan de servir, y se cierran las sesiones.
 * @returns { token, telefono, venceEn }; única vez que el token sale en claro
 */
async function prepararActivacion(tx, { rol, ...dueno }, telefonoAcceso, ahora) {
  await rechazarTelefonoRepetido(tx, telefonoAcceso, dueno);
  const token = generarToken();
  const activacionVence = new Date(ahora.getTime() + VIGENCIA_ENLACE_MS);
  const datos = { telefonoAcceso, secretoHash: await hashInservible(), activacionHash: resumirToken(token), activacionVence };
  const { id } = await tx.credencial.upsert({
    where: dueno,
    create: { rol, ...dueno, ...datos },
    update: { ...datos, intentosFallidos: 0, bloqueadaHasta: null },
  });
  await tx.sesion.deleteMany({ where: { credencialId: id } });
  return { token, telefono: telefonoAcceso, venceEn: activacionVence };
}

/**
 * Guarda la contraseña que eligió quien abrió el enlace y lo gasta. No inicia sesión.
 * @returns el teléfono con el que entra. Lanza 410 con el mismo mensaje si el enlace no existe, ya se usó o venció.
 */
async function activar(prisma, token, contrasena, ahora) {
  const errorEnlace = () => new ErrorEntrada("Este enlace ya no sirve. Pide otro al administrador", 410);
  if (typeof token !== "string" || token === "") throw errorEnlace();
  const activacionHash = resumirToken(token);
  const vigente = (c) => c?.activacionHash === activacionHash && c.activacionVence > ahora;

  const encontrada = await prisma.credencial.findUnique({ where: { activacionHash } });
  if (!vigente(encontrada)) throw errorEnlace();
  const { id, rol, repartidorId, restauranteId, telefonoAcceso } = encontrada;
  const secretoHash = await hashSecreto(leerContrasena(contrasena, telefonoAcceso));

  return prisma.$transaction(async (tx) => {
    // Otro envío pudo gastarlo, o el administrador generar uno nuevo, mientras se calculaba el hash.
    if (!vigente(await bloquearCredencial(tx, id))) throw errorEnlace();
    await tx.credencial.update({
      where: { id },
      data: { secretoHash, activacionHash: null, activacionVence: null, intentosFallidos: 0, bloqueadaHasta: null },
    });
    const entidadId = String(repartidorId ?? restauranteId);
    await tx.auditoria.create({
      data: {
        entidad: rol === "REPARTIDOR" ? "Repartidor" : "Restaurante",
        entidadId,
        accion: "CONTRASEÑA CREADA",
        usuario: `${rol.toLowerCase()}:${entidadId}`,
      },
    });
    return telefonoAcceso;
  });
}

module.exports = { iniciarSesion, activar, prepararActivacion, conTelefonoUnico, bloquearCredencial, rechazarTelefonoRepetido };
