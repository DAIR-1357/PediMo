// Reportes a soporte: ver y resolver. Un descuento al negocio se registra aparte, como reclamo.

const { SOPORTE_CLIENTE } = require("../../avisos/destinos");
const { ErrorEntrada, fechaISO, leerId, leerTexto } = require("../../entrada");
const { INCLUIR_FOTOS } = require("../../fotos");
const { presentarReporte } = require("../soporte");
const { auditar } = require("./comun");

const ESTADOS = ["ABIERTO", "RESUELTO"];
const MAX_LISTA = 200;

const DUENO = { select: { id: true, nombre: true, credencial: { select: { telefonoAcceso: true } } } };
const INCLUIR = {
  repartidor: DUENO,
  restaurante: DUENO,
  cliente: { select: { id: true, nombre: true, telefono: true } },
  pedido: { select: { dia: true, _count: { select: { chat: true } } } },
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
    tieneChat: r.pedido !== null && r.pedido._count.chat > 0, // rutas/admin/chat.js
  };
}

function registrarSoporteAdmin(router, prisma, { ahora, enviarAviso, avisarCuenta }) {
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

  router.post("/soporte/:id/resolver", async (req, res) => {
    const id = leerId(req.params.id, "del reporte");
    const respuesta = leerTexto(req.body?.respuesta, "la respuesta", 1000);
    const reporte = await prisma.$transaction(async (tx) => {
      const { count } = await tx.reporteSoporte.updateMany({
        where: { id, estado: "ABIERTO" },
        data: { estado: "RESUELTO", respuesta, resueltoEn: ahora() },
      });
      const actual = await tx.reporteSoporte.findUnique({ where: { id }, include: INCLUIR });
      if (!actual) throw new ErrorEntrada("Reporte no encontrado", 404);
      if (count === 0) throw new ErrorEntrada("El reporte ya está resuelto", 409);
      // Sin descripción ni respuesta: pueden traer datos personales, y siguen en el reporte.
      await auditar(tx, {
        entidad: "ReporteSoporte",
        entidadId: id,
        accion: "RESUELTO",
        valorAnterior: { estado: "ABIERTO" },
        valorNuevo: { estado: "RESUELTO" },
      });
      return actual;
    });
    res.json({ ok: true, reporte: presentarParaAdmin(reporte) });
    if (reporte.clienteId !== null) {
      const aviso = { titulo: "Respondimos tu reporte", texto: "Abre Pedimo, en Perfil, para ver la respuesta", ...SOPORTE_CLIENTE };
      avisarCuenta(prisma, enviarAviso, { clienteId: reporte.clienteId }, aviso, { ahora: ahora() });
    }
  });
}

module.exports = { registrarSoporteAdmin };
