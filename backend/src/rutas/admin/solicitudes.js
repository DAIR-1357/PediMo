// Solicitudes de incorporación: aprobar convierte la cuenta del solicitante en repartidor o negocio; rechazar pide un motivo.
// Al rechazar se conservan las fotos 30 días, para que la persona corrija sin tomarlas otra vez (src/limpieza.js).
// Las rechazadas se listan con su motivo y si ya se avisó a la persona.

const { bloquearCredencial } = require("../../credenciales");
const { ErrorEntrada, leerId, leerTexto } = require("../../entrada");
const { INCLUIR_FOTOS } = require("../../fotos");
const { exigirVigentes, presentarDatosRepartidor, presentarNegocio } = require("../../perfiles");
const { diaMexico } = require("../../semana");
const { auditar } = require("./comun");
const { crearRepartidor, leerAltaRepartidor } = require("./repartidores");
const { crearRestaurante, leerAltaRestaurante } = require("./restaurantes");

const presentarSolicitud = (s, hoy) => {
  const { id, tipo, nombre, telefono, direccion, contacto, creadaEn, fotos } = s;
  return {
    id, tipo, nombre, telefono, direccion, contacto, creadaEn: creadaEn.toISOString(), fotos,
    invitadoPor: s.invitadoPor ?? null, // { id, nombre } del repartidor que lo invitó
    conCuenta: s.credencialId !== null, // las anteriores a las cuentas no se pueden aprobar
    ...(tipo === "REPARTIDOR" ? presentarDatosRepartidor(s, hoy) : presentarNegocio(s)),
  };
};

/** Lo que la cuenta nueva toma de la solicitud; lo demás lo revisa y manda el administrador. */
function datosParaCuenta(s) {
  if (s.tipo === "RESTAURANTE") return { giro: s.giro, latitud: s.latitud, longitud: s.longitud };
  const { fechaNacimiento, tipoVehiculo, vehiculoPropio, placas, licenciaVence, seguroVence, invitadoPorId } = s;
  return { fechaNacimiento, tipoVehiculo, vehiculoPropio, placas, licenciaVence, seguroVence, invitadoPorId, perfilPendiente: true };
}

/** El seguro o la licencia pudieron vencer mientras esperaba. */
async function exigirDocumentos(tx, solicitud, hoy) {
  const documentos = await tx.foto.count({ where: { solicitudId: solicitud.id, tipo: { in: ["INE_FRENTE", "INE_REVERSO"] } } });
  if (documentos < 2) throw new ErrorEntrada("Esta solicitud no trae fotos de la INE. Recházala y pide que la corrija", 409);
  if (solicitud.tipoVehiculo === "MOTOCICLETA") exigirVigentes(solicitud, hoy, 409);
}

/** La cuenta del solicitante pasa a ser del repartidor o negocio, con su mismo teléfono y contraseña. Debe volver a entrar. */
async function entregarCuenta(tx, credencialId, rol, dueno) {
  if ((await bloquearCredencial(tx, credencialId))?.rol !== "SOLICITANTE") throw new ErrorEntrada("Esa cuenta ya se aprobó", 409);
  await tx.credencial.update({ where: { id: credencialId }, data: { rol, ...dueno } });
  await tx.sesion.deleteMany({ where: { credencialId } });
}

/**
 * Un rechazo por teléfono: el de su última solicitud resuelta. Si esa se aprobó, no aparece.
 * @param solicitudes ordenadas por id. Solo hay una pendiente por cuenta, así que es el orden en que se resolvieron.
 * @returns el último rechazo, con veces (rechazos desde la última aprobación) y otraPendiente; el más reciente primero
 */
function rechazosVigentes(solicitudes) {
  const grupos = new Map();
  for (const s of solicitudes) {
    const llave = s.telefono; // al corregir puede cambiar de repartidor a negocio
    const grupo = grupos.get(llave);
    if (s.estado === "APROBADA") grupos.delete(llave);
    else if (s.estado === "RECHAZADA") grupos.set(llave, { ...s, veces: (grupo?.veces ?? 0) + 1, otraPendiente: false });
    else if (grupo) grupo.otraPendiente = true;
  }
  return [...grupos.values()].sort((a, b) => b.resueltaEn - a.resueltaEn || b.id - a.id);
}

const presentarRechazo = ({ id, tipo, nombre, telefono, motivoRechazo, resueltaEn, avisoRechazoEn, veces, otraPendiente }) => ({
  id, tipo, nombre, telefono, motivo: motivoRechazo, rechazadaEn: resueltaEn.toISOString(),
  avisadaEn: avisoRechazoEn?.toISOString() ?? null, veces, otraPendiente,
});

async function buscarSolicitud(prisma, id) {
  const solicitud = await prisma.solicitud.findUnique({ where: { id } });
  if (!solicitud) throw new ErrorEntrada("Solicitud no encontrada", 404);
  return solicitud;
}

async function bloquearSolicitud(tx, id) {
  await tx.$queryRaw`SELECT id FROM solicitudes WHERE id = ${id} FOR UPDATE`;
  return buscarSolicitud(tx, id);
}

/** Bloquea la fila y la devuelve. Lanza 409 si ya se resolvió: un doble toque no crea dos cuentas. */
async function bloquearPendiente(tx, id) {
  const solicitud = await bloquearSolicitud(tx, id);
  const { estado, repartidorId, restauranteId } = solicitud;
  if (estado === "RECHAZADA") throw new ErrorEntrada("Esa solicitud ya se rechazó", 409);
  if (estado === "APROBADA") {
    const cuenta = repartidorId ? `repartidor número ${repartidorId}` : `negocio número ${restauranteId}`;
    throw new ErrorEntrada(`Esa solicitud ya se aprobó: es el ${cuenta}`, 409);
  }
  return solicitud;
}

function registrarSolicitudes(router, prisma, { ahora }) {
  router.get("/solicitudes", async (req, res) => {
    const hoy = diaMexico(ahora());
    const pendientes = await prisma.solicitud.findMany({
      where: { estado: "PENDIENTE" },
      orderBy: [{ creadaEn: "asc" }, { id: "asc" }],
      include: { ...INCLUIR_FOTOS, invitadoPor: { select: { id: true, nombre: true } } },
    });
    res.json({ ok: true, solicitudes: pendientes.map((s) => presentarSolicitud(s, hoy)) });
  });

  router.get("/solicitudes/rechazadas", async (req, res) => {
    const solicitudes = await prisma.solicitud.findMany({
      orderBy: { id: "asc" },
      select: {
        id: true, tipo: true, nombre: true, telefono: true, estado: true, motivoRechazo: true, resueltaEn: true, avisoRechazoEn: true,
      },
    });
    res.json({ ok: true, solicitudes: rechazosVigentes(solicitudes).map(presentarRechazo) });
  });

  // Recibe los mismos datos que un alta, ya revisados por el administrador.
  router.post("/solicitudes/:id/aprobar", async (req, res) => {
    const id = leerId(req.params.id, "de la solicitud");
    const { tipo } = await buscarSolicitud(prisma, id); // no cambia
    const esRepartidor = tipo === "REPARTIDOR";
    const datos = esRepartidor ? leerAltaRepartidor(req.body) : await leerAltaRestaurante(prisma, req.body);
    const respuesta = await prisma.$transaction(async (tx) => {
      const solicitud = await bloquearPendiente(tx, id);
      const { credencialId, telefono } = solicitud;
      if (credencialId === null) {
        throw new ErrorEntrada("Esta solicitud se envió sin verificar el teléfono. Recházala y pide que se registre", 409);
      }
      await exigirDocumentos(tx, solicitud, diaMexico(ahora()));
      const alta = { ...datosParaCuenta(solicitud), ...datos }; // lo que corrigió el administrador va primero
      const cuenta = esRepartidor ? await crearRepartidor(tx, alta) : await crearRestaurante(tx, alta);
      const dueno = esRepartidor ? { repartidorId: cuenta.id } : { restauranteId: cuenta.id };
      await tx.foto.updateMany({ where: { solicitudId: id }, data: { solicitudId: null, ...dueno } });
      await entregarCuenta(tx, credencialId, tipo, dueno);
      await tx.solicitud.update({ where: { id }, data: { estado: "APROBADA", resueltaEn: ahora(), ...dueno } });
      await auditar(tx, { entidad: "Solicitud", entidadId: id, accion: "APROBADA", valorNuevo: dueno });
      return { tipo, id: cuenta.id, nombre: cuenta.nombre, telefono };
    });
    res.status(201).json({ ok: true, ...respuesta });
  });

  router.post("/solicitudes/:id/rechazar", async (req, res) => {
    const id = leerId(req.params.id, "de la solicitud");
    const motivoRechazo = leerTexto(req.body?.motivo, "el motivo", 300);
    await prisma.$transaction(async (tx) => {
      await bloquearPendiente(tx, id);
      await tx.solicitud.update({ where: { id }, data: { estado: "RECHAZADA", motivoRechazo, resueltaEn: ahora() } });
      await auditar(tx, { entidad: "Solicitud", entidadId: id, accion: "RECHAZADA", valorNuevo: { motivo: motivoRechazo } });
    });
    res.json({ ok: true });
  });

  // El mensaje sale del WhatsApp del administrador: solo él sabe si lo envió.
  router.post("/solicitudes/:id/aviso", async (req, res) => {
    const id = leerId(req.params.id, "de la solicitud");
    const avisado = req.body?.avisado;
    if (typeof avisado !== "boolean") throw new ErrorEntrada("avisado debe ser true o false");
    await prisma.$transaction(async (tx) => {
      const { estado, avisoRechazoEn } = await bloquearSolicitud(tx, id);
      if (estado !== "RECHAZADA") throw new ErrorEntrada("Esa solicitud no está rechazada", 409);
      if ((avisoRechazoEn !== null) === avisado) return; // repetido: conserva la fecha del primero
      await tx.solicitud.update({ where: { id }, data: { avisoRechazoEn: avisado ? ahora() : null } });
      await auditar(tx, { entidad: "Solicitud", entidadId: id, accion: "AVISO DE RECHAZO", valorNuevo: { avisado } });
    });
    res.json({ ok: true });
  });
}

module.exports = { registrarSolicitudes };
