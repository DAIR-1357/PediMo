// Tarifas y reglas de las pruebas. limpiarTablas no las borra, así que una prueba hereda las que dejó la anterior.

const semilla = require("../../prisma/seed");

// Antes del reloj fijo de cualquier prueba: con la hora real, pasarían o fallarían según el día y la hora en que se corran.
const REGLAS_DESDE = new Date("2026-01-01T06:00:00Z");

const sembrar = (prisma, opciones = {}) => semilla.sembrar(prisma, { ahora: REGLAS_DESDE, ...opciones });

/** Deja las de siempre. Solo en pedimo_test: quien la llama ya lo verificó. */
async function restaurarReglas(prisma) {
  await prisma.parametros.deleteMany();
  await prisma.tarifa.deleteMany();
  await sembrar(prisma);
}

module.exports = { TARIFAS: semilla.TARIFAS, restaurarReglas, sembrar };
