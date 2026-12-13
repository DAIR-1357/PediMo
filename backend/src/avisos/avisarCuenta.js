// Aviso push a todas las sesiones de la app de una cuenta: el cliente (su pedido cambió), el negocio (pedido por aceptar)
// o el repartidor (se resolvió un pedido que canceló).

/**
 * Nunca lanza: el cambio ya está guardado y se ve en la app aunque el aviso falle. No se reintenta.
 * @param dueno { clienteId } | { restauranteId } | { repartidorId }. Al negocio, también a sus empleados: los avisos son de pedidos
 * @param soloDueno el aviso no es para los empleados
 * @param aviso { titulo, texto, etiqueta, ruta } sin datos personales: sale en la pantalla bloqueada. Etiqueta y ruta, de destinos.js
 */
async function avisarCuenta(prisma, enviar, dueno, aviso, { ahora, soloDueno = false, registrarError = console.error } = {}) {
  if (!enviar) return;
  const credencial = dueno.restauranteId && !soloDueno ? { OR: [dueno, { empleado: dueno }] } : dueno;
  try {
    const sesiones = await prisma.sesion.findMany({
      where: { origen: "APP", tokenPush: { not: null }, expiraEn: { gt: ahora }, credencial },
      select: { tokenPush: true },
    });
    const telefonos = sesiones.map((s) => s.tokenPush);
    const resultados = await Promise.allSettled(telefonos.map((tokenPush) => enviar({ ...aviso, tokenPush })));
    const fallas = resultados.map((r, i) => ({ error: r.reason, tokenPush: telefonos[i] })).filter((f) => f.error);
    const inservibles = fallas.filter((f) => f.error.inservible).map((f) => f.tokenPush);
    if (inservibles.length > 0) await prisma.sesion.updateMany({ where: { tokenPush: { in: inservibles } }, data: { tokenPush: null } });
    for (const { error } of fallas) if (!error.inservible) registrarError(`Aviso a la cuenta: ${error.message}`);
  } catch (error) {
    registrarError(`Aviso a la cuenta: ${error.name}`);
  }
}

module.exports = { avisarCuenta };
