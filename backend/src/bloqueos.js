/** Evita que dos peticiones iguales a la vez (doble toque) pasen la revisión de duplicados. Dura la transacción. */
async function bloquearRecurso(tx, recurso) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${`pedimo:${recurso}`}))::text AS bloqueo`;
}

module.exports = { bloquearRecurso };
