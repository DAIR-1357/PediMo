// Identifica al repartidor con su sesión (Authorization: Bearer).
// Provisional (solo desarrollo), si no llega Authorization: encabezado X-Repartidor-Id, habilitado con PEDIMO_ID_POR_ENCABEZADO=true.
// En producción el encabezado nunca se acepta. RETIRAR cuando las pantallas usen la sesión.

const { leerEntorno } = require("../entorno");
const { exigirSesion } = require("./leerSesion");

const ENCABEZADO = "x-repartidor-id";

function noAutorizado(res, error) {
  return res.status(401).json({ ok: false, error });
}

/** Id del encabezado temporal. Si no se acepta, responde 401 y devuelve null. */
function leerIdTemporal(req, res) {
  if (!leerEntorno().idPorEncabezado) {
    noAutorizado(res, "Identificación de repartidor no disponible");
    return null;
  }
  const valor = req.get(ENCABEZADO);
  if (!valor || !/^[1-9]\d{0,9}$/.test(valor)) {
    noAutorizado(res, "Falta o es inválido el encabezado X-Repartidor-Id");
    return null;
  }
  return Number(valor);
}

function identificarRepartidor(prisma, { ahora }) {
  return async function (req, res, next) {
    try {
      // Con Authorization no se mira el encabezado temporal, aunque la sesión no valga.
      const id =
        req.get("authorization") === undefined
          ? leerIdTemporal(req, res)
          : ((await exigirSesion(prisma, req, res, "REPARTIDOR", ahora()))?.repartidorId ?? null);
      if (id === null) return; // ya se respondió

      const repartidor = await prisma.repartidor.findUnique({
        where: { id },
        select: { id: true, nombre: true, estado: true },
      });
      if (!repartidor) return noAutorizado(res, "Repartidor no encontrado");
      if (repartidor.estado !== "ACTIVO") {
        return res.status(403).json({ ok: false, error: "Repartidor suspendido o dado de baja" });
      }

      req.repartidor = repartidor;
      next();
    } catch (error) {
      next(error);
    }
  };
}

module.exports = { identificarRepartidor };
