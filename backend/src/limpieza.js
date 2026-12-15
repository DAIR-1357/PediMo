// Borra lo que ya no se debe conservar: fotos de solicitudes y documentos rechazados, selfies revisadas, reportes resueltos y comprobantes revisados, ubicaciones de emergencias resueltas, mensajes del chat, códigos de verificación, mensajes de contacto atendidos y huellas de cupones terminados.

const { avisarDocumentos } = require("./documentos");
const { diaMexico } = require("./semana");
const { VENTANA_MS } = require("./codigos");

const HORA_MS = 60 * 60 * 1000;
const CADA_MS = 6 * HORA_MS;
// Lo promete el aviso de privacidad (frontend/src/pantallas/Privacidad.jsx).
const DIAS_FOTOS = 30;
const DIAS_COMPROBANTE = 90; // el folio y el monto se conservan
const DIAS_CONTACTO = 90; // desde que se atendió
const DIAS_CHAT = 30; // desde que se escribió

/** Las solicitudes rechazadas y los reportes resueltos antes de esta fecha ya no deben tener fotos. */
const limiteFotos = (ahora) => new Date(ahora.getTime() - DIAS_FOTOS * 24 * HORA_MS);

async function limpiar(prisma, ahora) {
  await prisma.foto.deleteMany({ where: { solicitud: { estado: "RECHAZADA", resueltaEn: { lte: limiteFotos(ahora) } } } });
  await prisma.foto.deleteMany({ where: { revision: { estado: "RECHAZADA", resueltaEn: { lte: limiteFotos(ahora) } } } });
  // Una selfie solo sirve para revisarla: también se borra la aprobada.
  await prisma.foto.deleteMany({ where: { revision: { tipo: "SELFIE", estado: "APROBADA", resueltaEn: { lte: limiteFotos(ahora) } } } });
  await prisma.foto.deleteMany({ where: { reporte: { estado: "RESUELTO", resueltoEn: { lte: limiteFotos(ahora) } } } });
  await prisma.foto.deleteMany({ where: { deposito: { estado: { not: "PENDIENTE" }, resueltoEn: { lte: new Date(ahora.getTime() - DIAS_COMPROBANTE * 24 * HORA_MS) } } } });
  await prisma.reporteSoporte.updateMany({
    where: { latitud: { not: null }, estado: "RESUELTO", resueltoEn: { lte: limiteFotos(ahora) } },
    data: { latitud: null, longitud: null },
  });
  await prisma.mensajeChat.deleteMany({ where: { creadoEn: { lte: new Date(ahora.getTime() - DIAS_CHAT * 24 * HORA_MS) } } });
  await prisma.mensajeContacto.deleteMany({ where: { atendidoEn: { lte: new Date(ahora.getTime() - DIAS_CONTACTO * 24 * HORA_MS) } } });
  const codigosViejos = { creadaEn: { lte: new Date(ahora.getTime() - VENTANA_MS) } };
  await prisma.verificacionTelefono.deleteMany({ where: codigosViejos });
  await prisma.verificacionCorreo.deleteMany({ where: codigosViejos });
  await prisma.usoCuponEliminado.deleteMany({ where: { cupon: { fin: { lt: diaMexico(ahora) } } } });
}

/** Al arrancar y cada 6 horas. También avisa de los documentos por vencer. */
function iniciarLimpieza(prisma, { enviarAviso = null } = {}) {
  const registrar = (tarea) => (e) => console.error(`${tarea}: ${e.name}${e.code ? ` ${e.code}` : ""}`);
  const ciclo = () => {
    limpiar(prisma, new Date()).catch(registrar("Limpieza"));
    avisarDocumentos(prisma, new Date(), { enviarAviso }).catch(registrar("Documentos por vencer"));
  };
  ciclo();
  setInterval(ciclo, CADA_MS).unref();
}

module.exports = { limiteFotos, limpiar, iniciarLimpieza };
