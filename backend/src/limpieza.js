// Borra lo que ya no se debe conservar: fotos de solicitudes rechazadas y códigos de verificación.

const { VENTANA_MS } = require("./verificacion");

const HORA_MS = 60 * 60 * 1000;
const CADA_MS = 6 * HORA_MS;
// Lo promete el aviso de privacidad (frontend/src/pantallas/Privacidad.jsx).
const DIAS_FOTOS_RECHAZADAS = 30;

/** Las rechazadas antes de esta fecha ya no deben tener fotos. */
const limiteFotos = (ahora) => new Date(ahora.getTime() - DIAS_FOTOS_RECHAZADAS * 24 * HORA_MS);

async function limpiar(prisma, ahora) {
  await prisma.foto.deleteMany({ where: { solicitud: { estado: "RECHAZADA", resueltaEn: { lte: limiteFotos(ahora) } } } });
  await prisma.verificacionTelefono.deleteMany({ where: { creadaEn: { lte: new Date(ahora.getTime() - VENTANA_MS) } } });
}

/** Al arrancar y cada 6 horas. */
function iniciarLimpieza(prisma) {
  const ciclo = () => limpiar(prisma, new Date()).catch((e) => console.error(`Limpieza: ${e.name}${e.code ? ` ${e.code}` : ""}`));
  ciclo();
  setInterval(ciclo, CADA_MS).unref();
}

module.exports = { limiteFotos, limpiar, iniciarLimpieza };
