// Reportes a soporte de un repartidor, un negocio o un cliente: GET y POST /soporte, dentro de las rutas de cada uno.
// Los atiende el administrador (rutas/admin/soporte.js).

const { bloquearRecurso } = require("../bloqueos");
const { ErrorEntrada, ID_MAXIMO, leerTexto } = require("../entrada");
const { INCLUIR_FOTOS, leerFotos } = require("../fotos");
const { presentarReembolso } = require("../reembolsos");

const CATEGORIAS = ["PEDIDO", "COBRO", "CUENTA", "APP", "ACCIDENTE", "OTRO"];
// El cliente siempre reporta desde un pedido suyo y puede mandar fotos.
const CATEGORIAS_CLIENTE = ["FALTA_PRODUCTO", "LLEGO_MAL", "NO_LLEGO", "COBRO", "OTRO"];
const MAX_FOTOS = 3;
const MAX_ABIERTOS = 10; // por cuenta
const MAX_LISTA = 50;

const INCLUIR = { ...INCLUIR_FOTOS, reembolso: true };

/** @param r con `fotos` y `reembolso` */
const presentarReporte = (r) => ({
  id: r.id,
  categoria: r.categoria,
  descripcion: r.descripcion,
  pedidoId: r.pedidoId,
  estado: r.estado,
  respuesta: r.respuesta,
  creadoEn: r.creadoEn.toISOString(),
  resueltoEn: r.resueltoEn?.toISOString() ?? null,
  fotos: r.fotos, // [{ id, tipo }], sin el contenido
  reembolso: r.reembolso ? presentarReembolso(r.reembolso) : null, // solo en los del cliente
});

function leerReporte(cuerpo, deCliente) {
  const c = cuerpo ?? {};
  if (!(deCliente ? CATEGORIAS_CLIENTE : CATEGORIAS).includes(c.categoria)) throw new ErrorEntrada("Elige el tipo de problema");
  const pedidoId = c.pedidoId ?? null;
  if (deCliente && pedidoId === null) throw new ErrorEntrada("Elige el pedido que tuvo el problema");
  if (pedidoId !== null && (!Number.isInteger(pedidoId) || pedidoId <= 0 || pedidoId > ID_MAXIMO)) {
    throw new ErrorEntrada("El número de pedido debe ser un entero positivo");
  }
  return {
    idRegistro: leerTexto(c.idRegistro, "idRegistro", 100),
    categoria: c.categoria,
    descripcion: leerTexto(c.descripcion, "la descripción del problema", 1000),
    pedidoId,
    fotos: { create: deCliente ? leerFotos(c.fotos ?? [], { REPORTE: [0, MAX_FOTOS] }) : [] },
  };
}

/**
 * @param leerDueno de la petición ya identificada a { repartidorId }, { restauranteId } o { clienteId }. También filtra sus pedidos.
 * @param deCliente usa sus categorías, exige el pedido y acepta fotos
 */
function registrarSoporte(router, prisma, { ahora, leerDueno, deCliente = false }) {
  router.get("/soporte", async (req, res) => {
    const reportes = await prisma.reporteSoporte.findMany({ where: leerDueno(req), include: INCLUIR, orderBy: { id: "desc" }, take: MAX_LISTA });
    res.json({ ok: true, reportes: reportes.map(presentarReporte) });
  });

  router.post("/soporte", async (req, res) => {
    const dueno = leerDueno(req);
    const datos = leerReporte(req.body, deCliente);
    const { repetido, reporte } = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, `soporte:${JSON.stringify(dueno)}`); // un doble toque no duplica ni rebasa el máximo
      const previo = await tx.reporteSoporte.findUnique({ where: { idRegistro: datos.idRegistro }, include: INCLUIR });
      if (previo) {
        const propio = Object.entries(dueno).every(([campo, id]) => previo[campo] === id);
        if (!propio) throw new ErrorEntrada("idRegistro ya se usó", 409);
        return { repetido: true, reporte: previo };
      }

      // Un pedido ajeno responde igual que uno que no existe.
      if (datos.pedidoId !== null && !(await tx.pedido.findFirst({ where: { id: datos.pedidoId, ...dueno }, select: { id: true } }))) {
        throw new ErrorEntrada("Pedido no encontrado", 404);
      }
      if ((await tx.reporteSoporte.count({ where: { ...dueno, estado: "ABIERTO" } })) >= MAX_ABIERTOS) {
        throw new ErrorEntrada(`Ya tienes ${MAX_ABIERTOS} reportes abiertos. Espera a que se resuelva alguno`, 429);
      }
      return { repetido: false, reporte: await tx.reporteSoporte.create({ data: { ...datos, ...dueno, creadoEn: ahora() }, include: INCLUIR }) };
    });
    res.status(repetido ? 200 : 201).json({ ok: true, repetido, reporte: presentarReporte(reporte) });
  });
}

module.exports = { registrarSoporte, presentarReporte, MAX_ABIERTOS };
