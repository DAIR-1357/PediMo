// Disponibilidad del repartidor: GET y POST /api/repartidor/disponibilidad.
// Se activa él mismo y se apaga sola al pasar la hora. Solo limita los pedidos nuevos, no los que ya tomó.

const { ErrorEntrada } = require("../entrada");
const { exigirApp } = require("../middleware/exigirApp");
const { exigirPerfil } = require("./perfilRepartidor");

// Lo que dura el horario de operación (7 a 11 pm).
const HORAS_DISPONIBLE = 4;
const ERROR_NO_DISPONIBLE = "Actívate como disponible para ver y tomar pedidos";

function estaDisponible({ disponibleHasta }, ahora) {
  return disponibleHasta !== null && disponibleHasta > ahora;
}

const presentar = (repartidor, ahora) => ({
  ok: true,
  disponibleHasta: estaDisponible(repartidor, ahora) ? repartidor.disponibleHasta.toISOString() : null,
});

function exigirDisponible(ahora) {
  return (req, res, next) => {
    if (!estaDisponible(req.repartidor, ahora())) return res.status(403).json({ ok: false, error: ERROR_NO_DISPONIBLE });
    next();
  };
}

function registrarDisponibilidad(router, prisma, { ahora, soloApp }) {
  router.get("/disponibilidad", (req, res) => {
    res.set("Cache-Control", "no-store").json(presentar(req.repartidor, ahora()));
  });

  const validar = (req, res, next) => {
    const disponible = req.body?.disponible;
    if (typeof disponible !== "boolean") throw new ErrorEntrada("Se espera { disponible: true o false }");
    // Desactivarse siempre se puede.
    if (disponible) return exigirApp(soloApp)(req, res, () => exigirPerfil(req, res, next));
    next();
  };

  // Activarse otra vez renueva las horas.
  router.post("/disponibilidad", validar, async (req, res) => {
    const momento = ahora();
    const disponibleHasta = req.body.disponible ? new Date(momento.getTime() + HORAS_DISPONIBLE * 3_600_000) : null;
    // Con estado ACTIVO en el filtro, una suspensión simultánea no queda con disponibilidad.
    const { count } = await prisma.repartidor.updateMany({
      where: { id: req.repartidor.id, estado: "ACTIVO" },
      data: { disponibleHasta },
    });
    if (count === 0) throw new ErrorEntrada("Repartidor suspendido o dado de baja", 403);
    res.json(presentar({ disponibleHasta }, momento));
  });
}

module.exports = { ERROR_NO_DISPONIBLE, HORAS_DISPONIBLE, estaDisponible, exigirDisponible, registrarDisponibilidad };
