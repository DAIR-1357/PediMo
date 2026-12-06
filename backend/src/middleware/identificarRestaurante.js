// Identifica al restaurante de la petición.
// TEMPORAL, SOLO DESARROLLO: encabezado X-Restaurante-Id, habilitado con PEDIMO_ID_POR_ENCABEZADO=true.
// En producción el encabezado nunca se acepta. REEMPLAZAR ANTES DEL PILOTO por PIN o token por restaurante.

const { leerEntorno } = require("../entorno");

const ENCABEZADO = "x-restaurante-id";
const ID_MAXIMO = 2147483647; // Int de PostgreSQL

function noAutorizado(res, error) {
  return res.status(401).json({ ok: false, error });
}

function identificarRestaurante(prisma) {
  return async function (req, res, next) {
    try {
      const { idPorEncabezado } = leerEntorno();
      if (!idPorEncabezado) return noAutorizado(res, "Identificación de restaurante no disponible");

      const valor = req.get(ENCABEZADO);
      if (!valor || !/^[1-9]\d{0,9}$/.test(valor) || Number(valor) > ID_MAXIMO) {
        return noAutorizado(res, "Falta o es inválido el encabezado X-Restaurante-Id");
      }

      const restaurante = await prisma.restaurante.findUnique({
        where: { id: Number(valor) },
        select: { id: true, nombre: true, estado: true, comisionPorcentaje: true },
      });
      if (!restaurante) return noAutorizado(res, "Restaurante no encontrado");
      if (restaurante.estado !== "ACTIVO") {
        return res.status(403).json({ ok: false, error: "Restaurante suspendido o dado de baja" });
      }

      req.restaurante = restaurante;
      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = { identificarRestaurante };
