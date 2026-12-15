// Solicitud para incorporarse como repartidor o negocio (tipo RESTAURANTE): /api/solicitudes, con sesión de solicitante.
// Datos y fotos llegan juntos: se guarda todo o nada. La revisa el administrador (rutas/admin/solicitudes.js).
// Si se rechaza, se corrige enviando otra, que puede usar las fotos de la anterior.

const express = require("express");
const { bloquearRecurso } = require("../bloqueos");
const { bloquearCredencial, formasDeEntrar } = require("../credenciales");
const { eliminarSolicitante } = require("../eliminarCuenta");
const { ErrorEntrada, leerTexto, leerUuid } = require("../entrada");
const { INCLUIR_FOTOS, leerFotos } = require("../fotos");
const { limiteFotos } = require("../limpieza");
const { leerReferidos } = require("../bonos");
const { leerInvitacion } = require("./invitacionRepartidor");
const { exigirSesion } = require("../middleware/leerSesion");
const { leerGiro, leerSolicitudRepartidor, leerUbicacion, presentarDatosRepartidor, presentarNegocio } = require("../perfiles");
const { diaMexico } = require("../semana");

// Contra envíos masivos, mientras no haya límite por IP.
const MAX_PENDIENTES = 100;
const MAX_FOTOS = 8;

const FOTOS_INE = { INE_FRENTE: [1, 1], INE_REVERSO: [1, 1] };
const FOTOS_MOTOCICLETA = { LICENCIA_FRENTE: [1, 1], LICENCIA_REVERSO: [1, 1], POLIZA_SEGURO: [1, 1] };
const FOTOS_NEGOCIO = { NEGOCIO: [1, 3] };

/** @returns { datos, limites } limites: cuántas fotos lleva de cada tipo */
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
  };
  if (c.aceptaAviso !== true) throw new ErrorEntrada("Para continuar debes aceptar el aviso de privacidad");
  const propias = esRepartidor ? (datos.tipoVehiculo === "MOTOCICLETA" ? FOTOS_MOTOCICLETA : {}) : FOTOS_NEGOCIO;
  return { datos: { ...datos, creadaEn: ahora, avisoAceptadoEn: ahora }, limites: { ...FOTOS_INE, ...propias } };
}

/** Ids de las fotos de la solicitud rechazada que se vuelven a usar. */
function leerIdsGuardadas(valor = []) {
  if (!Array.isArray(valor) || valor.length > MAX_FOTOS) throw new ErrorEntrada("fotosGuardadas debe ser una lista de fotos");
  return [...new Set(valor.map(leerUuid))];
}

const errorGuardadas = () => new ErrorEntrada("Ya no tenemos alguna de tus fotos anteriores. Agrégalas otra vez", 409);

const buscarUltima = (prisma, credencialId) =>
  prisma.solicitud.findFirst({ where: { credencialId }, orderBy: { id: "desc" }, include: { ...INCLUIR_FOTOS, invitadoPor: { select: { codigoInvitacion: true } } } });

/** Las que puede volver a usar: de su última solicitud, si se rechazó hace menos de 30 días. */
const fotosReutilizables = (s, ahora) => (s?.estado === "RECHAZADA" && s.resueltaEn > limiteFotos(ahora) ? s.fotos : []);

function presentarPropia(s, ahora) {
  const { tipo, estado, nombre, direccion, contacto, motivoRechazo, creadaEn } = s;
  return {
    tipo, estado, nombre, direccion, contacto, motivo: motivoRechazo, enviadaEn: creadaEn.toISOString(),
    codigoInvitacion: s.invitadoPor?.codigoInvitacion ?? null,
    ...(tipo === "REPARTIDOR" ? presentarDatosRepartidor(s, diaMexico(ahora)) : presentarNegocio(s)),
    fotos: fotosReutilizables(s, ahora),
  };
}

function crearRutasSolicitudes(prisma, { ahora, google = null }) {
  const router = express.Router();

  router.use(async (req, res, next) => {
    const credencial = await exigirSesion(prisma, req, res, "SOLICITANTE", ahora());
    if (!credencial) return; // ya se respondió
    res.set("Cache-Control", "no-store");
    req.credencialId = credencial.id;
    next();
  });

  // Nunca devuelve las imágenes: para corregir basta saber cuáles hay.
  router.get("/mia", async (req, res) => {
    const { telefonoAcceso } = await prisma.credencial.findUnique({ where: { id: req.credencialId }, select: { telefonoAcceso: true } });
    const ultima = await buscarUltima(prisma, req.credencialId);
    // Sin bono por invitar, el formulario no pide el código.
    const pideCodigo = (await leerReferidos(prisma, ahora())) !== null;
    const formas = await formasDeEntrar(prisma, { id: req.credencialId });
    // telefono null: falta verificarlo (/api/telefono) para poder enviar la solicitud.
    res.json({ ok: true, ...formas, telefono: telefonoAcceso, pideCodigo, solicitud: ultima && presentarPropia(ultima, ahora()) });
  });

  // Repetirla mientras está en revisión no es un error ni la cambia: la respuesta anterior pudo perderse.
  router.post("/", async (req, res) => {
    const { credencialId } = req;
    const momento = ahora();
    const { datos, limites } = leerSolicitud(req.body, momento);
    const ids = leerIdsGuardadas(req.body.fotosGuardadas);
    const anterior = await buscarUltima(prisma, credencialId);
    if (anterior?.estado === "PENDIENTE") return res.status(202).json({ ok: true });
    const guardadas = fotosReutilizables(anterior, momento).filter((f) => ids.includes(f.id));
    if (guardadas.length !== ids.length) throw errorGuardadas();
    const invitadoPorId = datos.tipo === "REPARTIDOR" ? await leerInvitacion(prisma, req.body.codigoInvitacion) : null;
    const nuevas = leerFotos(req.body.fotos, limites, guardadas);

    await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, "solicitudes"); // dos envíos a la vez no dejan dos pendientes
      const credencial = await bloquearCredencial(tx, credencialId);
      if (credencial?.rol !== "SOLICITANTE") throw new ErrorEntrada("Tu cuenta ya se aprobó. Vuelve a entrar", 409);
      if (credencial.telefonoAcceso === null) throw new ErrorEntrada("Antes de enviar tu solicitud, verifica tu teléfono", 409, { faltaTelefono: true });
      if (await tx.solicitud.findFirst({ where: { credencialId, estado: "PENDIENTE" }, select: { id: true } })) return;
      if ((await tx.solicitud.count({ where: { estado: "PENDIENTE" } })) >= MAX_PENDIENTES) {
        throw new ErrorEntrada("Por ahora no podemos recibir más solicitudes. Intenta otro día", 429);
      }
      const { id: solicitudId } = await tx.solicitud.create({
        data: { ...datos, invitadoPorId, credencialId, telefono: credencial.telefonoAcceso },
        select: { id: true },
      });
      const { count } = await tx.foto.updateMany({ where: { id: { in: ids }, solicitud: { credencialId } }, data: { solicitudId } });
      if (count !== ids.length) throw errorGuardadas();
      await tx.foto.deleteMany({ where: { solicitud: { credencialId, id: { not: solicitudId } } } }); // las que reemplazó
      // Un milisegundo entre ellas conserva el orden en que las eligió: la fachada primero.
      await tx.foto.createMany({ data: nuevas.map((f, i) => ({ ...f, solicitudId, creadaEn: new Date(momento.getTime() + i) })) });
    });
    res.status(202).json({ ok: true });
  });

  // Al momento, con sus solicitudes y sus fotos.
  router.delete("/cuenta", async (req, res) => {
    await eliminarSolicitante(prisma, google, req.credencialId, req.body ?? {}, ahora());
    res.json({ ok: true });
  });

  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message, ...error.datos });
    next(error);
  });

  return router;
}

module.exports = { crearRutasSolicitudes, MAX_PENDIENTES };
