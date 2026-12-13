// Código con que un repartidor invita a otros: GET /api/repartidor/invitacion.

const crypto = require("node:crypto");
const { leerReferidos } = require("../bonos");
const { ErrorEntrada } = require("../entrada");

const LETRAS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sin las que se confunden: I, L, O, 0 y 1
const LARGO = 6;
const generar = () => Array.from({ length: LARGO }, () => LETRAS[crypto.randomInt(LETRAS.length)]).join("");

/** Lo crea la primera vez. La condición en la escritura evita que dos peticiones a la vez dejen códigos distintos. */
async function obtenerCodigo(prisma, id) {
  for (let intento = 0; intento < 5; intento++) {
    const { codigoInvitacion } = await prisma.repartidor.findUnique({ where: { id }, select: { codigoInvitacion: true } });
    if (codigoInvitacion !== null) return codigoInvitacion;
    try {
      await prisma.repartidor.updateMany({ where: { id, codigoInvitacion: null }, data: { codigoInvitacion: generar() } });
    } catch (error) {
      if (error.code !== "P2002") throw error; // ya es de otro: se genera uno nuevo
    }
  }
  throw new Error("No se pudo generar el código de invitación");
}

function registrarInvitacion(router, prisma, { ahora }) {
  router.get("/invitacion", async (req, res) => {
    const id = req.repartidor.id;
    const regla = await leerReferidos(prisma, ahora());
    if (regla === null) return res.json({ ok: true, invitacion: null });
    const [codigo, invitados, conBono] = await Promise.all([
      obtenerCodigo(prisma, id),
      prisma.repartidor.count({ where: { invitadoPorId: id } }),
      prisma.bonoRepartidor.count({ where: { repartidorId: id, tipo: "REFERIDO" } }),
    ]);
    res.json({ ok: true, invitacion: { codigo, ...regla, invitados, conBono } });
  });
}

/** Código que escribe quien envía su solicitud. Vacío: nadie lo invitó. @returns el id de quien invita, o null */
async function leerInvitacion(prisma, valor) {
  if (valor === undefined || valor === null || valor === "") return null;
  const codigo = typeof valor === "string" ? valor.toUpperCase().replace(/[\s-]/g, "") : "";
  if (codigo === "") throw new ErrorEntrada("El código de invitación debe ser texto");
  const dueno = await prisma.repartidor.findFirst({ where: { codigoInvitacion: codigo, estado: "ACTIVO" }, select: { id: true } });
  if (!dueno) throw new ErrorEntrada("Ese código de invitación no existe. Revísalo o deja el campo vacío");
  return dueno.id;
}

module.exports = { leerInvitacion, registrarInvitacion };
