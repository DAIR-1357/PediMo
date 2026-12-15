// Inicio y cierre de sesión, con contraseña o con Google, y enlace de acceso: /api/sesion

const express = require("express");
const { activar, crearIntentosConexion, iniciarSesion } = require("../credenciales");
const { ErrorEntrada, leerCorreo, leerId, leerOrigen } = require("../entrada");
const { leerToken } = require("../middleware/leerSesion");
const { crearLimiteIp } = require("../limiteIp");
const { cerrarSesion } = require("../sesiones");
const { entrarConGoogle } = require("../verificacion");

const LARGO_MAXIMO = 200;

function leerSecreto(valor) {
  if (typeof valor !== "string" || valor === "") throw new ErrorEntrada("Falta la contraseña");
  if (valor.length > LARGO_MAXIMO) throw new ErrorEntrada("La contraseña es muy larga");
  return valor;
}

/** como: "cliente" entra a la cuenta de cliente. Sin él, a la de repartidor, negocio o administrador, que va aparte. */
function leerAmbito(como) {
  if (como !== undefined && como !== "cliente") throw new ErrorEntrada("como solo puede ser cliente");
  return como === "cliente" ? "CLIENTE" : "TRABAJO";
}

/** De quién es la sesión vencida que se renueva. */
function leerDueno({ rol, id }) {
  if (rol === "REPARTIDOR") return { rol, repartidorId: leerId(id, "del repartidor") };
  if (rol === "RESTAURANTE") return { rol, restauranteId: leerId(id, "del negocio") };
  if (rol === "EMPLEADO") return { rol, empleadoId: leerId(id, "del empleado") };
  if (rol === "CLIENTE") return { rol, clienteId: leerId(id, "del cliente") };
  throw new ErrorEntrada("rol debe ser REPARTIDOR, RESTAURANTE, EMPLEADO o CLIENTE");
}

/** @param google lo que devuelve crearGoogle(); null: no se entra con Google. limite: intentos fallidos por IP (src/limiteIp.js). Aparte está el bloqueo de cada cuenta (src/credenciales.js) */
function crearRutasSesion(prisma, { ahora, limite, google }) {
  const router = express.Router();
  const porIp = crearLimiteIp({ ...limite, ahora });
  const intentos = crearIntentosConexion();
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.post("/", async (req, res) => {
    const cuerpo = req.body ?? {};
    // Con correo se entra y el rol lo dice la credencial. Con rol e id se renueva una sesión vencida.
    const dueno = cuerpo.rol === undefined ? { ambito: leerAmbito(cuerpo.como), correo: leerCorreo(cuerpo.correo) } : leerDueno(cuerpo);
    const origen = leerOrigen(cuerpo.origen);
    const secreto = leerSecreto(cuerpo.secreto);
    const descontar = porIp.contar(req.ip); // antes de comparar: muchos a la vez no pasan del límite
    const sesion = await iniciarSesion(prisma, dueno, secreto, ahora(), { ip: req.ip, intentos }, origen);
    descontar();
    res.json({ ok: true, ...sesion });
  });

  // credencial: la que da Google. crear: abre la cuenta de quien quiere unirse. Con rol e id se renueva una sesión vencida.
  router.post("/google", async (req, res) => {
    if (!google) throw new ErrorEntrada("Por ahora no se puede entrar con Google", 503);
    const { credencial, como, rol, id, crear } = req.body ?? {};
    const dueno = rol === undefined ? null : leerDueno({ rol, id });
    const ambito = rol === "CLIENTE" ? "CLIENTE" : leerAmbito(como);
    const origen = leerOrigen(req.body?.origen);
    const descontar = porIp.contar(req.ip);
    const sesion = await entrarConGoogle(prisma, google, { credencial, ambito, dueno, crear: crear === true, origen }, ahora());
    descontar();
    res.json({ ok: true, ...sesion });
  });

  // Con el enlace que envió el administrador o el dueño. Elige con qué entra y queda dentro.
  router.post("/activar", async (req, res) => {
    const { token, registro, contrasena, credencialGoogle, origen } = req.body ?? {};
    const sesion = await activar(prisma, google, { token, registro, contrasena, credencialGoogle, origen: leerOrigen(origen) }, ahora());
    res.json({ ok: true, ...sesion });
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
