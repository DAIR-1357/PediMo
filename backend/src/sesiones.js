// Sesiones con token aleatorio. En la base solo queda su SHA-256: quien lea la tabla no puede usarlas.
// Basta SHA-256 sin sal porque el token tiene 256 bits al azar, a diferencia de un PIN.

const crypto = require("node:crypto");

const BYTES_TOKEN = 32;
const HORA_MS = 60 * 60 * 1000;
const DURACION_MS = Object.freeze({
  REPARTIDOR: 30 * 24 * HORA_MS,
  RESTAURANTE: 30 * 24 * HORA_MS,
  EMPLEADO: 30 * 24 * HORA_MS,
  ADMINISTRADOR: 12 * HORA_MS,
  SOLICITANTE: 30 * 24 * HORA_MS,
  CLIENTE: 90 * 24 * HORA_MS, // Como en las apps de comida: no se le pide la contraseña seguido
});

const generarToken = () => crypto.randomBytes(BYTES_TOKEN).toString("base64url");
const resumirToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

/** Única vez que el token sale en claro. Aprovecha para borrar las sesiones vencidas de la credencial. */
async function crearSesion(prisma, credencial, ahora = new Date(), origen = "WEB") {
  const token = generarToken();
  const expiraEn = new Date(ahora.getTime() + DURACION_MS[credencial.rol]);
  await prisma.sesion.deleteMany({ where: { credencialId: credencial.id, expiraEn: { lte: ahora } } });
  await prisma.sesion.create({ data: { credencialId: credencial.id, origen, tokenHash: resumirToken(token), creadaEn: ahora, expiraEn } });
  return { token, expiraEn };
}

/** Devuelve la credencial dueña del token, con el origen de la sesión, o null si no existe o ya venció. No revisa bloqueadaHasta. */
async function buscarCredencial(prisma, token, ahora = new Date()) {
  const sesion = await prisma.sesion.findUnique({
    where: { tokenHash: resumirToken(token) },
    select: { origen: true, expiraEn: true, credencial: { select: { id: true, rol: true, repartidorId: true, restauranteId: true, clienteId: true, empleado: { select: { id: true, restauranteId: true, nombre: true } } } } },
  });
  return sesion && sesion.expiraEn > ahora ? { ...sesion.credencial, origen: sesion.origen } : null;
}

async function cerrarSesion(prisma, token) {
  await prisma.sesion.deleteMany({ where: { tokenHash: resumirToken(token) } });
}

module.exports = { DURACION_MS, generarToken, resumirToken, crearSesion, buscarCredencial, cerrarSesion };
