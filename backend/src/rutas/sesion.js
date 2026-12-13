// Inicio y cierre de sesión, y creación de la contraseña: /api/sesion

const express = require("express");
const { activar, iniciarSesion } = require("../credenciales");
const { ErrorEntrada, leerDigitosTelefono, leerId, leerOrigen } = require("../entrada");
const { leerToken } = require("../middleware/leerSesion");
const { cerrarSesion } = require("../sesiones");

const LARGO_MAXIMO = 200;

function leerSecreto(valor) {
  if (typeof valor !== "string" || valor === "") throw new ErrorEntrada("Falta la contraseña");
  if (valor.length > LARGO_MAXIMO) throw new ErrorEntrada("La contraseña es muy larga");
  return valor;
}

/**
 * Con teléfono se entra; el rol lo dice la credencial. Con rol e id se renueva una sesión vencida.
 * como: "cliente" entra a la cuenta de cliente de ese teléfono. Sin él, a la de repartidor, negocio o administrador:
 * así las versiones de la app anteriores al cliente siguen igual.
 */
function leerDueno({ telefono, rol, id, como }) {
  if (como !== undefined && como !== "cliente") throw new ErrorEntrada("como solo puede ser cliente");
  if (rol === undefined) {
    const digitos = leerDigitosTelefono(telefono);
    return como === "cliente" ? { telefonoCliente: digitos } : { telefonoAcceso: digitos };
  }
  if (rol === "REPARTIDOR") return { rol, repartidorId: leerId(id, "del repartidor") };
  if (rol === "RESTAURANTE") return { rol, restauranteId: leerId(id, "del negocio") };
  if (rol === "EMPLEADO") return { rol, empleadoId: leerId(id, "del empleado") };
  if (rol === "CLIENTE") return { rol, clienteId: leerId(id, "del cliente") };
  throw new ErrorEntrada("rol debe ser REPARTIDOR, RESTAURANTE, EMPLEADO o CLIENTE");
}

function crearRutasSesion(prisma, { ahora }) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.post("/", async (req, res) => {
    const cuerpo = req.body ?? {};
    const dueno = leerDueno(cuerpo);
    const origen = leerOrigen(cuerpo.origen);
    res.json({ ok: true, ...(await iniciarSesion(prisma, dueno, leerSecreto(cuerpo.secreto), ahora(), origen)) });
  });

  // Con el enlace que envió el administrador. Después se entra de la forma normal.
  router.post("/activar", async (req, res) => {
    const { token, contrasena } = req.body ?? {};
    res.json({ ok: true, telefono: await activar(prisma, token, contrasena, ahora()) });
  });

  // Repetirlo, o cerrar una sesión ya vencida, no es un error.
  router.delete("/", async (req, res) => {
    const token = leerToken(req);
    if (!token) throw new ErrorEntrada("Falta la sesión que se va a cerrar", 401);
    await cerrarSesion(prisma, token);
    res.json({ ok: true });
  });

  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasSesion };
