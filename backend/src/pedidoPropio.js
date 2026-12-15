// Un repartidor no lleva su propio pedido: cobraría el envío, los cupones y los bonos de un viaje que no existe.

const ultimos10 = (telefono) => (telefono ?? "").replace(/\D/g, "").slice(-10);

/** Los teléfonos del repartidor: el de su ficha y con el que entra. Los incompletos no cuentan. */
async function leerTelefonos(cliente, repartidorId) {
  const { telefono, credencial } = await cliente.repartidor.findUnique({
    where: { id: repartidorId },
    select: { telefono: true, credencial: { select: { telefonoAcceso: true } } },
  });
  return [telefono, credencial?.telefonoAcceso].map(ultimos10).filter((t) => t.length === 10);
}

/** Función pura. Lo pidió él o es quien lo recibe. @param telefonos lo que devuelve leerTelefonos() */
const esPropio = ({ clienteTelefono, receptorTelefono }, telefonos) => [clienteTelefono, receptorTelefono].some((t) => telefonos.includes(ultimos10(t)));

module.exports = { esPropio, leerTelefonos };
