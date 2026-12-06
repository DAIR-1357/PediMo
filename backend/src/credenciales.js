// Inicio de sesión con PIN o contraseña, bloqueo por intentos fallidos y generación de PIN.

const crypto = require("node:crypto");
const { ErrorEntrada } = require("./entrada");
const { hashSecreto, verificarSecreto } = require("./secretos");
const { crearSesion } = require("./sesiones");

const MAX_FALLOS = 5;
const BLOQUEO_MS = 15 * 60 * 1000;

const INCLUIR_DUENO = { repartidor: { select: { estado: true } }, restaurante: { select: { estado: true } } };

const errorDatos = () => new ErrorEntrada("Los datos de acceso no son correctos", 401);

let hashSenuelo;

/** Rechaza sin comparar el secreto real, pero tarda lo mismo: no revela si la credencial existe o está bloqueada. */
async function rechazarSinComparar(secreto) {
  hashSenuelo ??= hashSecreto(crypto.randomBytes(16).toString("hex"));
  await verificarSecreto(secreto, await hashSenuelo);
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
 * @param dueno { rol, repartidorId } | { rol, restauranteId } | { rol: "ADMINISTRADOR" }
 * @returns { token, expiraEn }. Lanza ErrorEntrada: 401 (mismo error para id, secreto o bloqueo) o 403.
 */
async function iniciarSesion(prisma, dueno, secreto, ahora) {
  const encontrada = await prisma.credencial.findFirst({ where: dueno, select: { id: true } });
  const reservada = encontrada && (await reservarIntento(prisma, encontrada.id, ahora));
  if (!reservada) return rechazarSinComparar(secreto);

  const { id, secretoHash } = reservada;
  if (!(await verificarSecreto(secreto, secretoHash))) throw errorDatos();

  return prisma.$transaction(async (tx) => {
    const credencial = await bloquearCredencial(tx, id);
    // El PIN pudo cambiar mientras se comparaba: el anterior ya no debe abrir sesión.
    if (credencial?.secretoHash !== secretoHash) throw errorDatos();
    await tx.credencial.update({ where: { id }, data: { intentosFallidos: 0, bloqueadaHasta: null } });
    const persona = credencial.repartidor ?? credencial.restaurante;
    if (persona && persona.estado !== "ACTIVO") return null;
    return crearSesion(tx, credencial, ahora);
  }).then((sesion) => {
    // Fuera de la transacción, para que el reinicio de la cuenta sí se guarde.
    if (!sesion) throw new ErrorEntrada("Cuenta suspendida o dada de baja", 403);
    return sesion;
  });
}

const generarPin = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");

/** Crea la credencial o cambia su secreto. Quita el bloqueo y cierra las sesiones. */
async function guardarPin(tx, { rol, ...dueno }, secretoHash) {
  const { id } = await tx.credencial.upsert({
    where: dueno,
    create: { rol, ...dueno, secretoHash },
    update: { secretoHash, intentosFallidos: 0, bloqueadaHasta: null },
  });
  await tx.sesion.deleteMany({ where: { credencialId: id } });
}

module.exports = { iniciarSesion, generarPin, guardarPin };
