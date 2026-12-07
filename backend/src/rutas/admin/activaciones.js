// Enlace para que un repartidor o restaurante cree su contraseña. El administrador lo envía desde su WhatsApp al teléfono
// con el que entrará: abrirlo demuestra que ese número es suyo. El token sale solo en esta respuesta.

const { conTelefonoUnico, prepararActivacion } = require("../../credenciales");
const { leerId, leerTelefono } = require("../../entrada");
const { auditar, bloquearRepartidor, bloquearRestaurante } = require("./comun");

function registrarActivaciones(router, prisma, { ahora }) {
  function registrar(recurso, { entidad, de, bloquear, dueno }) {
    router.post(`/${recurso}/:id/activacion`, async (req, res) => {
      const id = leerId(req.params.id, de);
      const telefono = leerTelefono(req.body?.telefono);
      const activacion = await conTelefonoUnico(() =>
        prisma.$transaction(async (tx) => {
          await bloquear(tx, id);
          const preparada = await prepararActivacion(tx, dueno(id), telefono, ahora());
          await auditar(tx, { entidad, entidadId: id, accion: "ENLACE DE ACCESO GENERADO" });
          return preparada;
        })
      );
      res.json({ ok: true, activacion });
    });
  }

  registrar("repartidores", {
    entidad: "Repartidor",
    de: "del repartidor",
    bloquear: bloquearRepartidor,
    dueno: (repartidorId) => ({ rol: "REPARTIDOR", repartidorId }),
  });
  registrar("restaurantes", {
    entidad: "Restaurante",
    de: "del negocio",
    bloquear: bloquearRestaurante,
    dueno: (restauranteId) => ({ rol: "RESTAURANTE", restauranteId }),
  });
}

module.exports = { registrarActivaciones };
