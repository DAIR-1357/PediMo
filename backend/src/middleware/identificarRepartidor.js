// Identifica al repartidor de la petición.
// Provisional (solo desarrollo): encabezado X-Repartidor-Id, habilitado con PEDIMO_ID_POR_ENCABEZADO=true.
// En producción el encabezado nunca se acepta. Antes del piloto: PIN o token por repartidor.

const { leerEntorno } = require("../entorno");

const ENCABEZADO = "x-repartidor-id";

function noAutorizado(res, error) {
  return res.status(401).json({ ok: false, error });
}

function identificarRepartidor(prisma) {
  return async function (req, res, next) {
    try {
      const { idPorEncabezado } = leerEntorno();
      if (!idPorEncabezado) return noAutorizado(res, "Identificación de repartidor no disponible");

      const valor = req.get(ENCABEZADO);
      if (!valor || !/^[1-9]\d{0,9}$/.test(valor)) return noAutorizado(res, "Falta o es inválido el encabezado X-Repartidor-Id");

      const repartidor = await prisma.repartidor.findUnique({
        where: { id: Number(valor) },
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
