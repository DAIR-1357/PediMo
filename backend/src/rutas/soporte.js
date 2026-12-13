// Reportes a soporte de un repartidor o un negocio: GET y POST /soporte, dentro de las rutas de cada uno.
// Los atiende el administrador (rutas/admin/soporte.js).

const { bloquearRecurso } = require("../bloqueos");
const { ErrorEntrada, ID_MAXIMO, leerTexto } = require("../entrada");

const CATEGORIAS = ["PEDIDO", "COBRO", "CUENTA", "APP", "ACCIDENTE", "OTRO"];
const MAX_ABIERTOS = 10; // por cuenta
const MAX_LISTA = 50;

const presentarReporte = (r) => ({
  id: r.id,
  categoria: r.categoria,
  descripcion: r.descripcion,
  pedidoId: r.pedidoId,
  estado: r.estado,
  respuesta: r.respuesta,
  creadoEn: r.creadoEn.toISOString(),
  resueltoEn: r.resueltoEn?.toISOString() ?? null,
});

function leerReporte(cuerpo) {
  const c = cuerpo ?? {};
  if (!CATEGORIAS.includes(c.categoria)) throw new ErrorEntrada("Elige el tipo de problema");
  const pedidoId = c.pedidoId ?? null;
  if (pedidoId !== null && (!Number.isInteger(pedidoId) || pedidoId <= 0 || pedidoId > ID_MAXIMO)) {
    throw new ErrorEntrada("El número de pedido debe ser un entero positivo");
  }
  return {
    idRegistro: leerTexto(c.idRegistro, "idRegistro", 100),
    categoria: c.categoria,
    descripcion: leerTexto(c.descripcion, "la descripción del problema", 1000),
    pedidoId,
  };
}

/** @param leerDueno de la petición ya identificada a { repartidorId } o { restauranteId }. También filtra sus pedidos. */
function registrarSoporte(router, prisma, { ahora, leerDueno }) {
  router.get("/soporte", async (req, res) => {
    const reportes = await prisma.reporteSoporte.findMany({ where: leerDueno(req), orderBy: { id: "desc" }, take: MAX_LISTA });
    res.json({ ok: true, reportes: reportes.map(presentarReporte) });
  });

  router.post("/soporte", async (req, res) => {
    const dueno = leerDueno(req);
    const datos = leerReporte(req.body);
    const { repetido, reporte } = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, `soporte:${JSON.stringify(dueno)}`); // un doble toque no duplica ni rebasa el máximo
      const previo = await tx.reporteSoporte.findUnique({ where: { idRegistro: datos.idRegistro } });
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
      return { repetido: false, reporte: await tx.reporteSoporte.create({ data: { ...datos, ...dueno, creadoEn: ahora() } }) };
    });
    res.status(repetido ? 200 : 201).json({ ok: true, repetido, reporte: presentarReporte(reporte) });
  });
}

module.exports = { registrarSoporte, presentarReporte, MAX_ABIERTOS };
