// Botón de emergencia del repartidor: POST /api/repartidor/emergencia. El teléfono ya llamó al 911 por su cuenta; esto
// solo avisa a Pedimo. Queda como reporte a soporte, sin el máximo de los demás, y lo atiende el administrador.

const crypto = require("node:crypto");
const { bloquearRecurso } = require("../bloqueos");
const { validarPunto } = require("../calculos/distancia");
const { ESTADOS_ACTIVOS } = require("../limites");

const DESCRIPCION = "Tocó el botón de emergencia. Llámale ahora.";

/** El punto del teléfono o, si no mandó uno bueno, el último que compartió. Nunca rechaza el aviso por la ubicación. */
function elegirPunto(cuerpo, guardado) {
  const { latitud, longitud } = cuerpo ?? {};
  try {
    validarPunto({ latitud, longitud }, "La ubicación");
    return { latitud, longitud };
  } catch {
    return guardado && { latitud: guardado.latitud, longitud: guardado.longitud };
  }
}

function registrarEmergencia(router, prisma, { ahora, tiempoReal, ubicaciones }) {
  // Tocarlo otra vez mientras sigue abierta solo actualiza dónde está.
  router.post("/emergencia", async (req, res) => {
    const repartidorId = req.repartidor.id;
    const punto = elegirPunto(req.body, ubicaciones.leer(repartidorId));
    const reporte = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, `emergencia:${repartidorId}`);
      const abierta = await tx.reporteSoporte.findFirst({ where: { repartidorId, categoria: "EMERGENCIA", estado: "ABIERTO" } });
      if (abierta) return punto ? tx.reporteSoporte.update({ where: { id: abierta.id }, data: punto }) : abierta;
      const pedido = await tx.pedido.findFirst({ where: { repartidorId, estado: { in: ESTADOS_ACTIVOS } }, select: { id: true }, orderBy: { estado: "desc" } });
      return tx.reporteSoporte.create({
        data: {
          idRegistro: `emergencia-${crypto.randomUUID()}`, categoria: "EMERGENCIA", descripcion: DESCRIPCION, repartidorId, pedidoId: pedido?.id ?? null, creadoEn: ahora(), ...punto,
        },
      });
    });
    res.status(201).json({ ok: true, reporteId: reporte.id, conUbicacion: reporte.latitud !== null });
    tiempoReal.avisarEmergencia();
  });
}

module.exports = { registrarEmergencia };
