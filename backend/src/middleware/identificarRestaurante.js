// Identifica al restaurante con su sesión (Authorization: Bearer).
// TEMPORAL, SOLO DESARROLLO, si no llega Authorization: encabezado X-Restaurante-Id, habilitado con PEDIMO_ID_POR_ENCABEZADO=true.
// En producción el encabezado nunca se acepta. RETIRAR cuando las pantallas usen la sesión.

const { leerEntorno } = require("../entorno");
const { exigirSesion } = require("./leerSesion");

const ENCABEZADO = "x-restaurante-id";
const ID_MAXIMO = 2147483647; // Int de PostgreSQL

function noAutorizado(res, error) {
  return res.status(401).json({ ok: false, error });
}

/** Id del encabezado temporal. Si no se acepta, responde 401 y devuelve null. */
function leerIdTemporal(req, res) {
  if (!leerEntorno().idPorEncabezado) {
    noAutorizado(res, "Identificación de restaurante no disponible");
    return null;
  }
  const valor = req.get(ENCABEZADO);
  if (!valor || !/^[1-9]\d{0,9}$/.test(valor) || Number(valor) > ID_MAXIMO) {
    noAutorizado(res, "Falta o es inválido el encabezado X-Restaurante-Id");
    return null;
  }
  return Number(valor);
}

function identificarRestaurante(prisma, { ahora }) {
  return async function (req, res, next) {
    try {
      // Con Authorization no se mira el encabezado temporal, aunque la sesión no valga.
      const id =
        req.get("authorization") === undefined
          ? leerIdTemporal(req, res)
          : ((await exigirSesion(prisma, req, res, "RESTAURANTE", ahora()))?.restauranteId ?? null);
      if (id === null) return; // ya se respondió

      const restaurante = await prisma.restaurante.findUnique({
        where: { id },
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
