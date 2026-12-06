// PIN de repartidores y restaurantes. Se muestra solo en esta respuesta: en la base queda su hash.

const { generarPin, guardarPin } = require("../../credenciales");
const { leerId } = require("../../entrada");
const { hashSecreto } = require("../../secretos");
const { auditar, bloquearRepartidor, bloquearRestaurante } = require("./comun");

function registrarPines(router, prisma) {
  function registrar(recurso, { entidad, de, bloquear, dueno }) {
    router.post(`/${recurso}/:id/pin`, async (req, res) => {
      const id = leerId(req.params.id, de);
      const pin = generarPin();
      const secretoHash = await hashSecreto(pin);
      await prisma.$transaction(async (tx) => {
        await bloquear(tx, id);
        await guardarPin(tx, dueno(id), secretoHash);
        await auditar(tx, { entidad, entidadId: id, accion: "PIN GENERADO" });
      });
      res.json({ ok: true, pin });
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
    de: "del restaurante",
    bloquear: bloquearRestaurante,
    dueno: (restauranteId) => ({ rol: "RESTAURANTE", restauranteId }),
  });
}

module.exports = { registrarPines };
