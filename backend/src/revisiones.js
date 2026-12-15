// Lo que manda el repartidor y revisa el administrador en el panel: documentos que renueva, su nueva foto de perfil y su selfie.
// Hasta aprobarlos vale lo anterior. La compara una persona: no hay reconocimiento facial.

const crypto = require("node:crypto");
const { DISPONIBLES, PERFIL } = require("./avisos/destinos");
const { bloquearRecurso } = require("./bloqueos");
const { DOCUMENTOS } = require("./documentos");
const { ErrorEntrada, fechaISO, leerId, leerTexto } = require("./entrada");
const { INCLUIR_FOTOS, leerFotos } = require("./fotos");
const { leerFecha, presentarFecha } = require("./perfiles");
const { auditar, bloquearRepartidor } = require("./rutas/admin/comun");
const { diaMexico } = require("./semana");

const FOTOS = Object.freeze({
  LICENCIA: { LICENCIA_FRENTE: [1, 1], LICENCIA_REVERSO: [1, 1] },
  SEGURO: { POLIZA_SEGURO: [1, 1] },
  ROSTRO: { ROSTRO: [1, 1] },
  SELFIE: { SELFIE: [1, 1] },
});
/** El ROSTRO se manda desde el perfil (rutas/perfilRepartidor.js). */
const ENVIABLES = ["LICENCIA", "SEGURO", "SELFIE"];
const esDocumento = (tipo) => DOCUMENTOS.some((d) => d.tipo === tipo);
/** Lo que se le avisa al resolver. [título, texto] */
const AVISOS = Object.freeze({
  DOCUMENTO: { aprobar: ["Aprobamos tu documento", "Ya quedó la nueva fecha en tu perfil"], rechazar: ["No pudimos aceptar tu documento", "Revisa el motivo en tu perfil y mándalo otra vez"] },
  ROSTRO: { aprobar: ["Aprobamos tu nueva foto", "Ya quedó en tu perfil"], rechazar: ["No pudimos aceptar tu nueva foto", "Se queda la anterior. Revisa el motivo en tu perfil"] },
  SELFIE: { aprobar: ["Aprobamos tu selfie", "Ya puedes tomar pedidos"], rechazar: ["No pudimos aceptar tu selfie", "Manda otra para volver a tomar pedidos"] },
});
const MAX_LISTA = 10;
const MAX_RESUELTAS = 30;

const presentarRevision = (r) => ({
  id: r.id,
  tipo: r.tipo,
  venceEn: presentarFecha(r.venceEn),
  estado: r.estado,
  motivoRechazo: r.motivoRechazo,
  creadaEn: r.creadaEn.toISOString(),
  resueltaEn: r.resueltaEn?.toISOString() ?? null,
});

function leerRevision(cuerpo, hoy) {
  const c = cuerpo ?? {};
  if (!ENVIABLES.includes(c.tipo)) throw new ErrorEntrada("Elige qué documento vas a renovar");
  const venceEn = esDocumento(c.tipo) ? leerFecha(c.venceEn, "cuándo vence") : null;
  if (venceEn !== null && venceEn < hoy) throw new ErrorEntrada("Ese documento ya está vencido");
  return { idRegistro: leerTexto(c.idRegistro, "idRegistro", 100), tipo: c.tipo, venceEn, fotos: { create: leerFotos(c.fotos, FOTOS[c.tipo]) } };
}

/** Siempre en este orden: lo que manda a la vez se atiende uno por uno, y no se cruza con el administrador. @returns el repartidor */
async function bloquearRevisiones(tx, repartidorId) {
  await bloquearRecurso(tx, `revisiones:${repartidorId}`);
  return bloquearRepartidor(tx, repartidorId);
}

/** Una foto nueva suya sustituye a la que esperaba revisión. */
const quitarPendiente = (tx, repartidorId, tipo) => tx.revisionRepartidor.deleteMany({ where: { repartidorId, tipo, estado: "PENDIENTE" } });

/** Llamar después de bloquearRevisiones. @param foto de leerFotos */
async function pedirCambioRostro(tx, { repartidorId, foto, ahora }) {
  await quitarPendiente(tx, repartidorId, "ROSTRO");
  await tx.revisionRepartidor.create({ data: { idRegistro: `rostro-${crypto.randomUUID()}`, repartidorId, tipo: "ROSTRO", creadaEn: ahora, fotos: { create: foto } } });
}

/** GET y POST /api/repartidor/revisiones */
function registrarRevisiones(router, prisma, { ahora }) {
  router.get("/revisiones", async (req, res) => {
    const revisiones = await prisma.revisionRepartidor.findMany({ where: { repartidorId: req.repartidor.id }, orderBy: { id: "desc" }, take: MAX_LISTA });
    res.set("Cache-Control", "no-store").json({ ok: true, revisiones: revisiones.map(presentarRevision) });
  });

  router.post("/revisiones", async (req, res) => {
    const repartidorId = req.repartidor.id;
    const datos = leerRevision(req.body, diaMexico(ahora()));
    const { repetido, revision } = await prisma.$transaction(async (tx) => {
      const { tipoVehiculo } = await bloquearRevisiones(tx, repartidorId);
      const previa = await tx.revisionRepartidor.findUnique({ where: { idRegistro: datos.idRegistro } });
      if (previa) {
        if (previa.repartidorId !== repartidorId) throw new ErrorEntrada("idRegistro ya se usó", 409);
        return { repetido: true, revision: previa };
      }
      if (datos.tipo === "SELFIE") {
        await quitarPendiente(tx, repartidorId, "SELFIE");
        await tx.repartidor.update({ where: { id: repartidorId }, data: { selfieEn: ahora() } });
      } else if (tipoVehiculo !== "MOTOCICLETA") throw new ErrorEntrada("La licencia y el seguro son solo de quien reparte en motocicleta", 409);
      if (await tx.revisionRepartidor.findFirst({ where: { repartidorId, tipo: datos.tipo, estado: "PENDIENTE" }, select: { id: true } })) {
        throw new ErrorEntrada("Ya nos mandaste ese documento. Espera a que lo revisemos", 409);
      }
      return { repetido: false, revision: await tx.revisionRepartidor.create({ data: { ...datos, repartidorId, creadaEn: ahora() } }) };
    });
    res.status(repetido ? 200 : 201).json({ ok: true, repetido, revision: presentarRevision(revision) });
  });
}

const INCLUIR = { ...INCLUIR_FOTOS, repartidor: { select: { id: true, nombre: true, telefono: true, fotos: { where: { tipo: "ROSTRO" }, select: { id: true, tipo: true } } } } };
/** rostro: su foto de perfil, para compararla; null si no tiene. */
const presentarParaAdmin = ({ repartidor: { fotos: [rostro = null], ...repartidor }, ...r }) => ({ ...presentarRevision(r), repartidor, fotos: r.fotos, rostro: esDocumento(r.tipo) ? null : rostro });

/** /api/admin/revisiones */
function registrarRevisionesAdmin(router, prisma, { ahora, enviarAviso, avisarCuenta }) {
  const avisar = ({ repartidorId, tipo }, accion) => {
    const [titulo, texto] = AVISOS[esDocumento(tipo) ? "DOCUMENTO" : tipo][accion];
    avisarCuenta(prisma, enviarAviso, { repartidorId }, { titulo, texto, ...(tipo === "SELFIE" ? { ...DISPONIBLES, etiqueta: "selfie" } : PERFIL) }, { ahora: ahora() });
  };

  router.get("/revisiones", async (req, res) => {
    const [pendientes, resueltas] = await Promise.all([
      prisma.revisionRepartidor.findMany({ where: { estado: "PENDIENTE" }, include: INCLUIR, orderBy: { id: "asc" } }),
      prisma.revisionRepartidor.findMany({ where: { estado: { not: "PENDIENTE" } }, include: INCLUIR, orderBy: { resueltaEn: "desc" }, take: MAX_RESUELTAS }),
    ]);
    res.json({ ok: true, pendientes: pendientes.map(presentarParaAdmin), resueltas: resueltas.map(presentarParaAdmin) });
  });

  /** Bloquea al repartidor, como su edición, y lee la revisión ya bloqueada. */
  async function abrir(tx, id) {
    const previa = await tx.revisionRepartidor.findUnique({ where: { id }, select: { repartidorId: true } });
    if (!previa) throw new ErrorEntrada("Documento no encontrado", 404);
    const repartidor = await bloquearRepartidor(tx, previa.repartidorId);
    const revision = await tx.revisionRepartidor.findUnique({ where: { id }, include: INCLUIR });
    if (revision?.estado !== "PENDIENTE") throw new ErrorEntrada(revision ? "Ese documento ya se revisó" : "El repartidor mandó otra foto. Actualiza la lista", 409);
    return { repartidor, revision };
  }

  /** Las fotos nuevas toman el lugar de las anteriores. El dueño no va en su sello: se siguen abriendo. */
  async function reemplazarFotos(tx, { id, repartidorId, tipo }) {
    await tx.foto.deleteMany({ where: { repartidorId, tipo: { in: Object.keys(FOTOS[tipo]) } } });
    await tx.foto.updateMany({ where: { revisionId: id }, data: { revisionId: null, repartidorId } });
  }

  /** @returns lo que cambia del repartidor */
  async function aplicar(tx, revision) {
    if (revision.tipo === "SELFIE") return { selfieRechazada: false }; // solo se compara: se borra a los 30 días (src/limpieza.js)
    await reemplazarFotos(tx, revision);
    if (revision.tipo === "ROSTRO") return {};
    const { campo, avisado } = DOCUMENTOS.find((d) => d.tipo === revision.tipo);
    return { [campo]: revision.venceEn, [avisado]: null };
  }

  router.post("/revisiones/:id/aprobar", async (req, res) => {
    const id = leerId(req.params.id, "del documento");
    const revision = await prisma.$transaction(async (tx) => {
      const { repartidor, revision: anterior } = await abrir(tx, id);
      const { repartidorId, tipo, venceEn } = anterior;
      if (venceEn !== null && venceEn < diaMexico(ahora())) throw new ErrorEntrada("Ese documento venció mientras esperaba revisión. Recházalo y pide otro", 409);
      await tx.repartidor.update({ where: { id: repartidorId }, data: await aplicar(tx, anterior) });
      const campo = DOCUMENTOS.find((d) => d.tipo === tipo)?.campo;
      const actual = await tx.revisionRepartidor.update({ where: { id }, data: { estado: "APROBADA", resueltaEn: ahora() }, include: INCLUIR });
      await auditar(tx, {
        entidad: "Repartidor", entidadId: repartidorId, accion: `${tipo} ${campo ? "RENOVADA" : "APROBADA"}`,
        ...(campo ? { valorAnterior: { [campo]: presentarFecha(repartidor[campo]) } } : {}), valorNuevo: { ...(campo ? { [campo]: fechaISO(venceEn) } : {}), revisionId: id },
      });
      return actual;
    });
    res.json({ ok: true, revision: presentarParaAdmin(revision) });
    avisar(revision, "aprobar");
  });

  router.post("/revisiones/:id/rechazar", async (req, res) => {
    const id = leerId(req.params.id, "del documento");
    const motivo = leerTexto(req.body?.motivo, "el motivo", 300);
    const revision = await prisma.$transaction(async (tx) => {
      const { revision: anterior } = await abrir(tx, id);
      if (anterior.tipo === "SELFIE") await tx.repartidor.update({ where: { id: anterior.repartidorId }, data: { selfieRechazada: true } });
      const actual = await tx.revisionRepartidor.update({ where: { id }, data: { estado: "RECHAZADA", motivoRechazo: motivo, resueltaEn: ahora() }, include: INCLUIR });
      await auditar(tx, { entidad: "Repartidor", entidadId: anterior.repartidorId, accion: `${anterior.tipo} RECHAZADA`, valorNuevo: { revisionId: id, motivo } });
      return actual;
    });
    res.json({ ok: true, revision: presentarParaAdmin(revision) });
    avisar(revision, "rechazar");
  });
}

module.exports = { bloquearRevisiones, pedirCambioRostro, registrarRevisiones, registrarRevisionesAdmin };
