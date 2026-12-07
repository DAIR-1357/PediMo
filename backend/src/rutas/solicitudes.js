// Solicitud pública para incorporarse como repartidor o negocio (tipo RESTAURANTE): POST /api/solicitudes
// Datos y fotos llegan juntos: se guarda todo o nada.
// No crea ninguna cuenta: la revisa el administrador (rutas/admin/solicitudes.js).

const express = require("express");
const { bloquearRecurso } = require("../bloqueos");
const { ErrorEntrada, leerTelefono, leerTexto } = require("../entrada");
const { leerFotos } = require("../fotos");
const { leerGiro, leerSolicitudRepartidor, leerUbicacion } = require("../perfiles");
const { diaMexico } = require("../semana");

// Contra envíos masivos, mientras no haya límite por IP.
const MAX_PENDIENTES = 100;

const FOTOS_INE = { INE_FRENTE: [1, 1], INE_REVERSO: [1, 1] };
const FOTOS_MOTOCICLETA = { LICENCIA_FRENTE: [1, 1], LICENCIA_REVERSO: [1, 1], POLIZA_SEGURO: [1, 1] };
const FOTOS_NEGOCIO = { NEGOCIO: [1, 3] };

/** @returns { datos, fotos } listos para guardar. Las fotos van al final: son lo más lento de revisar. */
function leerSolicitud(cuerpo, ahora) {
  const c = cuerpo ?? {};
  const { tipo } = c;
  if (tipo !== "REPARTIDOR" && tipo !== "RESTAURANTE") throw new ErrorEntrada("tipo debe ser REPARTIDOR o RESTAURANTE");
  const esRepartidor = tipo === "REPARTIDOR";
  const datos = {
    tipo,
    nombre: leerTexto(c.nombre, "el nombre", 100),
    ...(esRepartidor
      ? leerSolicitudRepartidor(c, diaMexico(ahora))
      : {
          giro: leerGiro(c.giro),
          direccion: leerTexto(c.direccion, "la dirección", 300),
          ...leerUbicacion(c.ubicacion),
          contacto: leerTexto(c.contacto, "la persona responsable", 100),
        }),
    telefono: leerTelefono(c.telefono),
  };
  if (c.aceptaAviso !== true) throw new ErrorEntrada("Para continuar debes aceptar el aviso de privacidad");
  const propias = esRepartidor ? (datos.tipoVehiculo === "MOTOCICLETA" ? FOTOS_MOTOCICLETA : {}) : FOTOS_NEGOCIO;
  return { datos: { ...datos, creadaEn: ahora, avisoAceptadoEn: ahora }, fotos: leerFotos(c.fotos, { ...FOTOS_INE, ...propias }) };
}

function crearRutasSolicitudes(prisma, { ahora }) {
  const router = express.Router();

  // Responde igual si el teléfono ya tiene cuenta o solicitud: no revela quién trabaja con Pedimo.
  // Con cuenta también se guarda: el panel le avisa al administrador, que puede aclararlo con la persona.
  router.post("/", async (req, res) => {
    const { datos, fotos } = leerSolicitud(req.body, ahora());
    await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, "solicitudes"); // dos envíos a la vez no dejan dos pendientes
      if ((await tx.solicitud.count({ where: { estado: "PENDIENTE" } })) >= MAX_PENDIENTES) {
        throw new ErrorEntrada("Por ahora no podemos recibir más solicitudes. Intenta otro día", 429);
      }
      const { telefono, tipo } = datos;
      const pendiente = await tx.solicitud.findFirst({ where: { telefono, tipo, estado: "PENDIENTE" }, select: { id: true } });
      if (pendiente) return;
      const { id: solicitudId } = await tx.solicitud.create({ data: datos, select: { id: true } });
      await tx.foto.createMany({ data: fotos.map((f) => ({ ...f, solicitudId })) });
    });
    res.status(202).json({ ok: true });
  });

  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasSolicitudes, MAX_PENDIENTES };
