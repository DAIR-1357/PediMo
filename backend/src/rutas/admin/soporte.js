// Reportes a soporte: ver y resolver. Al resolver el de un cliente se le puede devolver dinero (src/reembolsos.js).

const { CUENTA_REPARTIDOR, SOPORTE_CLIENTE, pedidoNegocio } = require("../../avisos/destinos");
const { aCentavos, aPesos } = require("../../calculos/dinero");
const { ErrorEntrada, fechaISO, leerId, leerTexto } = require("../../entrada");
const { INCLUIR_FOTOS } = require("../../fotos");
const { crearReembolso, INCLUIR_REEMBOLSABLE, leerReembolso, maximosReembolso } = require("../../reembolsos");
const { presentarReporte } = require("../soporte");
const { auditar } = require("./comun");

const ESTADOS = ["ABIERTO", "RESUELTO"];
const MAX_LISTA = 200;

const DUENO = { select: { id: true, nombre: true, credencial: { select: { telefonoAcceso: true } } } };
const INCLUIR = {
  repartidor: DUENO,
  restaurante: DUENO,
  cliente: { select: { id: true, nombre: true, telefono: true } },
  pedido: { include: { ...INCLUIR_REEMBOLSABLE, _count: { select: { chat: true } } } },
  reembolso: true,
  ...INCLUIR_FOTOS,
};

function presentarAutor(r) {
  if (r.cliente) return { rol: "CLIENTE", ...r.cliente };
  const { id, nombre, credencial } = r.repartidor ?? r.restaurante;
  // telefono: con el que entra, siempre de 10 dígitos. Null si no tiene.
  return { rol: r.repartidor ? "REPARTIDOR" : "RESTAURANTE", id, nombre, telefono: credencial?.telefonoAcceso ?? null };
}

function presentarParaAdmin(r) {
  return {
    ...presentarReporte(r),
    diaPedido: r.pedido ? fechaISO(r.pedido.dia) : null,
    autor: presentarAutor(r),
    ubicacion: r.latitud === null ? null : { latitud: Number(r.latitud), longitud: Number(r.longitud) }, // de una emergencia
    reembolso: r.reembolso ? { ...presentarReporte(r).reembolso, responsable: r.reembolso.responsable } : null,
    // Lo más que se le puede devolver según quién lo paga. Solo mientras se decide.
    maximosReembolso: r.estado === "ABIERTO" && r.cliente && r.pedido ? maximosReembolso(r.pedido) : null,
    tieneChat: r.pedido !== null && r.pedido._count.chat > 0, // rutas/admin/chat.js
  };
}

function registrarSoporteAdmin(router, prisma, { ahora, enviarAviso, avisarCuenta, pagos = null }) {
  /** A quién le toca pagar el reembolso, si no es Pedimo. Sin datos del cliente. */
  function avisarResponsable({ reembolso, pedido }) {
    const titulo = `Reembolso del pedido ${pedido.id}`;
    const monto = `$${aPesos(aCentavos(reembolso.monto))}`;
    const aviso = (dueno, texto, destino, opciones = {}) => avisarCuenta(prisma, enviarAviso, dueno, { titulo, texto, ...destino }, { ahora: ahora(), ...opciones });
    if (reembolso.responsable === "NEGOCIO") aviso({ restauranteId: pedido.restauranteId }, `Se te cobran ${monto} en tu corte`, pedidoNegocio(pedido.id), { soloDueno: true });
    if (reembolso.responsable === "REPARTIDOR") aviso({ repartidorId: pedido.repartidorId }, `Se te descuentan ${monto} de tu cuenta`, CUENTA_REPARTIDOR);
  }

  // Los abiertos, del más antiguo al más nuevo: así se atienden. Los demás, al revés.
  router.get("/soporte", async (req, res) => {
    const { estado } = req.query;
    if (estado !== undefined && !ESTADOS.includes(estado)) throw new ErrorEntrada(`estado debe ser ${ESTADOS.join(", ")}`);
    const reportes = await prisma.reporteSoporte.findMany({
      where: { estado },
      include: INCLUIR,
      orderBy: { id: estado === "ABIERTO" ? "asc" : "desc" },
      take: MAX_LISTA,
    });
    res.json({ ok: true, reportes: reportes.map(presentarParaAdmin) });
  });

  // La franja roja del panel. Aparte de la lista, para pedirla desde cualquier pantalla.
  router.get("/soporte/emergencias", async (req, res) => {
    const reportes = await prisma.reporteSoporte.findMany({ where: { estado: "ABIERTO", categoria: "EMERGENCIA" }, include: INCLUIR, orderBy: { id: "asc" } });
    res.json({ ok: true, emergencias: reportes.map(presentarParaAdmin) });
  });

  /** reembolso: { montoCentavos, responsable }, opcional y solo en el de un cliente. */
  router.post("/soporte/:id/resolver", async (req, res) => {
    const id = leerId(req.params.id, "del reporte");
    const respuesta = leerTexto(req.body?.respuesta, "la respuesta", 1000);
    const devolver = leerReembolso(req.body?.reembolso);
    const reporte = await prisma.$transaction(async (tx) => {
      const { count } = await tx.reporteSoporte.updateMany({
        where: { id, estado: "ABIERTO" },
        data: { estado: "RESUELTO", respuesta, resueltoEn: ahora() },
      });
      const guardado = await tx.reporteSoporte.findUnique({ where: { id }, select: { id: true, clienteId: true, pedidoId: true } });
      if (!guardado) throw new ErrorEntrada("Reporte no encontrado", 404);
      if (count === 0) throw new ErrorEntrada("El reporte ya está resuelto", 409);
      if (devolver) await crearReembolso(tx, { reporte: guardado, ...devolver, ahora: ahora() });
      // Sin descripción ni respuesta: pueden traer datos personales, y siguen en el reporte.
      await auditar(tx, {
        entidad: "ReporteSoporte",
        entidadId: id,
        accion: "RESUELTO",
        valorAnterior: { estado: "ABIERTO" },
        valorNuevo: { estado: "RESUELTO", ...(devolver ? { reembolso: { pedidoId: guardado.pedidoId, ...devolver } } : {}) },
      });
      return tx.reporteSoporte.findUnique({ where: { id }, include: INCLUIR });
    });
    // Si falla, queda en proceso y se reintenta (src/vencimientos.js).
    if (pagos && reporte.reembolso?.hechoEn === null) await pagos.devolverReembolsos(reporte.pedidoId);
    const final = reporte.reembolso ? await prisma.reporteSoporte.findUnique({ where: { id }, include: INCLUIR }) : reporte;
    res.json({ ok: true, reporte: presentarParaAdmin(final) });
    if (reporte.reembolso) avisarResponsable(reporte);
    if (reporte.clienteId !== null) {
      const texto = reporte.reembolso ? "Te devolvemos dinero. Abre Pedimo, en Perfil, para ver cuánto" : "Abre Pedimo, en Perfil, para ver la respuesta";
      const aviso = { titulo: "Respondimos tu reporte", texto, ...SOPORTE_CLIENTE };
      avisarCuenta(prisma, enviarAviso, { clienteId: reporte.clienteId }, aviso, { ahora: ahora() });
    }
  });
}

module.exports = { registrarSoporteAdmin };
