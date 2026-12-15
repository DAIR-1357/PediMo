// Disponibilidad del repartidor: GET y POST /api/repartidor/disponibilidad.
// Se activa él mismo y se apaga sola al pasar la hora. Solo limita los pedidos nuevos, no los que ya tomó.

const { leerVigentes } = require("../configuracion");
const { motivoSinPermiso, motivoVencidos, tocaSelfie } = require("../documentos");
const { ErrorEntrada } = require("../entrada");
const { exigirApp } = require("../middleware/exigirApp");
const { ERROR_NO_DISPONIBLE, estaDisponible } = require("../tomarPedido");
const { exigirPerfil } = require("./perfilRepartidor");

// Lo que dura el horario de operación (7 a 11 pm).
const HORAS_DISPONIBLE = 4;

/** "PEDIR", "EN_REVISION" si le rechazaron una y ya mandó otra, o null: no hace falta. */
async function estadoSelfie(prisma, repartidor, instante) {
  if (repartidor.selfieRechazada) {
    const enviada = await prisma.revisionRepartidor.count({ where: { repartidorId: repartidor.id, tipo: "SELFIE", estado: "PENDIENTE" } });
    return enviada > 0 ? "EN_REVISION" : "PEDIR";
  }
  return tocaSelfie(repartidor, (await leerVigentes(prisma, instante))?.diasSelfie ?? 0, instante) ? "PEDIR" : null;
}

const presentar = async (prisma, repartidor, ahora) => ({
  ok: true,
  disponibleHasta: estaDisponible(repartidor, ahora) ? repartidor.disponibleHasta.toISOString() : null,
  aceptaAutomatico: repartidor.aceptaAutomatico,
  documentosVencidos: motivoVencidos(repartidor, ahora), // por qué no puede tomar pedidos; null: están vigentes
  selfie: await estadoSelfie(prisma, repartidor, ahora),
  selfieRechazada: repartidor.selfieRechazada, // hasta que se apruebe otra no toma pedidos
});

function exigirDisponible(ahora) {
  return (req, res, next) => {
    if (!estaDisponible(req.repartidor, ahora())) return res.status(403).json({ ok: false, error: ERROR_NO_DISPONIBLE });
    next();
  };
}

/** @param alActivarse () => void: quizá ya hay un pedido para él, si acepta en automático */
function registrarDisponibilidad(router, prisma, { ahora, soloApp, alActivarse = () => {} }) {
  router.get("/disponibilidad", async (req, res) => {
    res.set("Cache-Control", "no-store").json(await presentar(prisma, req.repartidor, ahora()));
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
    const sinPermiso = req.body.disponible ? motivoSinPermiso(req.repartidor, momento) : null;
    if (sinPermiso) throw new ErrorEntrada(sinPermiso, 409);
    if (req.body.disponible && (await estadoSelfie(prisma, req.repartidor, momento)) === "PEDIR") {
      throw new ErrorEntrada("Tómate una selfie para activarte: así confirmamos que eres tú. Si no ves dónde, actualiza la app", 409);
    }
    const disponibleHasta = req.body.disponible ? new Date(momento.getTime() + HORAS_DISPONIBLE * 3_600_000) : null;
    // Con estado ACTIVO en el filtro, una suspensión simultánea no queda con disponibilidad.
    const { count } = await prisma.repartidor.updateMany({
      where: { id: req.repartidor.id, estado: "ACTIVO" },
      data: { disponibleHasta },
    });
    if (count === 0) throw new ErrorEntrada("Repartidor suspendido o dado de baja", 403);
    res.json(await presentar(prisma, { ...req.repartidor, disponibleHasta }, momento));
    if (disponibleHasta !== null && req.repartidor.aceptaAutomatico) alActivarse();
  });

  const validarModo = (req, res, next) => {
    if (typeof req.body?.activo !== "boolean") throw new ErrorEntrada("Se espera { activo: true o false }");
    if (req.body.activo) return exigirApp(soloApp)(req, res, () => exigirPerfil(req, res, next));
    next();
  };

  // Aceptar en automático (src/repartir.js). Se queda como lo deje; solo funciona mientras está disponible.
  router.post("/automatico", validarModo, async (req, res) => {
    const aceptaAutomatico = req.body.activo;
    await prisma.repartidor.update({ where: { id: req.repartidor.id }, data: { aceptaAutomatico } });
    res.json(await presentar(prisma, { ...req.repartidor, aceptaAutomatico }, ahora()));
    if (aceptaAutomatico) alActivarse();
  });
}

module.exports = { HORAS_DISPONIBLE, estaDisponible, exigirDisponible, registrarDisponibilidad };
