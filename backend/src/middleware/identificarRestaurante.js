// Identifica al restaurante con su sesión (Authorization: Bearer) y lo deja en req.restaurante. Entra el dueño, o un
// empleado (req.empleado) solo a lo que permite src/empleados.js. req.usuario es quien queda en Auditoría.

const { puedeEmpleado } = require("../empleados");
const { exigirSesion } = require("./leerSesion");

function identificarRestaurante(prisma, { ahora }) {
  // Express 5 pasa a next los errores de un middleware async.
  return async function (req, res, next) {
    const credencial = await exigirSesion(prisma, req, res, ["RESTAURANTE", "EMPLEADO"], ahora());
    if (!credencial) return; // ya se respondió
    const empleado = credencial.rol === "EMPLEADO" ? credencial.empleado : null;

    const restaurante = await prisma.restaurante.findUnique({
      where: { id: empleado?.restauranteId ?? credencial.restauranteId },
      select: { id: true, nombre: true, estado: true, comisionPorcentaje: true },
    });
    if (restaurante?.estado !== "ACTIVO") {
      return res.status(403).json({ ok: false, error: "Negocio suspendido o dado de baja" });
    }

    if (empleado && !puedeEmpleado(req)) {
      return res.status(403).json({ ok: false, error: "Eso solo lo puede hacer el dueño del negocio" });
    }

    req.restaurante = restaurante;
    req.empleado = empleado;
    req.usuario = `restaurante:${restaurante.id}${empleado ? `/empleado:${empleado.id}` : ""}`;
    req.origenSesion = credencial.origen;
    next();
  };
}

module.exports = { identificarRestaurante };
