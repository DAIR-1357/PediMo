// Borra lo que ya no se debe conservar: fotos de solicitudes rechazadas, reportes resueltos y comprobantes revisados, ubicaciones de emergencias resueltas, mensajes del chat y códigos de verificación.

const { VENTANA_MS } = require("./verificacion");

const HORA_MS = 60 * 60 * 1000;
const CADA_MS = 6 * HORA_MS;
// Lo promete el aviso de privacidad (frontend/src/pantallas/Privacidad.jsx).
const DIAS_FOTOS = 30;
const DIAS_COMPROBANTE = 90; // el folio y el monto se conservan
const DIAS_CHAT = 30; // desde que se escribió

/** Las solicitudes rechazadas y los reportes resueltos antes de esta fecha ya no deben tener fotos. */
const limiteFotos = (ahora) => new Date(ahora.getTime() - DIAS_FOTOS * 24 * HORA_MS);

async function limpiar(prisma, ahora) {
  await prisma.foto.deleteMany({ where: { solicitud: { estado: "RECHAZADA", resueltaEn: { lte: limiteFotos(ahora) } } } });
  await prisma.foto.deleteMany({ where: { reporte: { estado: "RESUELTO", resueltoEn: { lte: limiteFotos(ahora) } } } });
  await prisma.foto.deleteMany({ where: { deposito: { estado: { not: "PENDIENTE" }, resueltoEn: { lte: new Date(ahora.getTime() - DIAS_COMPROBANTE * 24 * HORA_MS) } } } });
  await prisma.reporteSoporte.updateMany({
    where: { latitud: { not: null }, estado: "RESUELTO", resueltoEn: { lte: limiteFotos(ahora) } },
    data: { latitud: null, longitud: null },
  });
  await prisma.mensajeChat.deleteMany({ where: { creadoEn: { lte: new Date(ahora.getTime() - DIAS_CHAT * 24 * HORA_MS) } } });
  await prisma.verificacionTelefono.deleteMany({ where: { creadaEn: { lte: new Date(ahora.getTime() - VENTANA_MS) } } });
}

/** Al arrancar y cada 6 horas. */
function iniciarLimpieza(prisma) {
  const ciclo = () => limpiar(prisma, new Date()).catch((e) => console.error(`Limpieza: ${e.name}${e.code ? ` ${e.code}` : ""}`));
  ciclo();
  setInterval(ciclo, CADA_MS).unref();
}

module.exports = { limiteFotos, limpiar, iniciarLimpieza };
