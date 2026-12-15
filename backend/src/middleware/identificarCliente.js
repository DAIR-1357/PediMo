// Identifica al cliente de la app con su sesión (Authorization: Bearer) y lo deja en req.cliente.

const { exigirSesion } = require("./leerSesion");

function identificarCliente(prisma, { ahora }) {
  // Express 5 pasa a next los errores de un middleware async.
  return async function (req, res, next) {
    const credencial = await exigirSesion(prisma, req, res, "CLIENTE", ahora());
    if (!credencial) return; // ya se respondió

    const cliente = await prisma.cliente.findUnique({
      where: { id: credencial.clienteId },
      select: { id: true, nombre: true, telefono: true, estado: true, bloqueadoPorImpago: true, motivoBloqueo: true },
    });
    if (cliente?.estado !== "ACTIVO") {
      return res.status(403).json({ ok: false, error: "Tu cuenta está suspendida. Escríbenos a soporte" });
    }

    req.cliente = cliente;
    req.origenSesion = credencial.origen;
    next();
  };
}

module.exports = { identificarCliente };
