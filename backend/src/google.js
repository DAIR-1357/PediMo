// Entrar con Google. El teléfono o la página recibe de Google una credencial (un JWT firmado) y aquí se comprueba.
// La cuenta se reconoce por sub, que nunca cambia; el correo puede cambiar de dueño.

const { OAuth2Client } = require("google-auth-library");
const { ErrorEntrada, leerCorreo } = require("./entrada");

const LARGO_MAXIMO = 5000;

/** @returns { clienteId, problema }. clienteId null: no se puede entrar con Google. Con `problema` (texto) el servidor no arranca. */
function leerGoogle(env = process.env) {
  const clienteId = (env.PEDIMO_GOOGLE_CLIENTE_ID ?? "").trim();
  if (clienteId === "") return { clienteId: null, problema: null };
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clienteId)) {
    return { clienteId: null, problema: "PEDIMO_GOOGLE_CLIENTE_ID debe terminar en .apps.googleusercontent.com" };
  }
  return { clienteId, problema: null };
}

const errorGoogle = () => new ErrorEntrada("No pudimos comprobar tu cuenta de Google. Intenta otra vez", 400);
const FALLAS_DE_RED = ["ENOTFOUND", "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EAI_AGAIN"];

/**
 * El correo solo se toma en cuenta si Google responde por él: es de Gmail, o de una empresa que lo administra ahí (hd).
 * De cualquier otro, Google lo comprobó alguna vez pero hoy puede ser de otra persona.
 */
function leerCorreoDe({ email, email_verified: verificado, hd }) {
  let correo;
  try {
    correo = leerCorreo(email);
  } catch {
    return { correo: null, correoSinConfirmar: null };
  }
  const responde = verificado === true && (correo.endsWith("@gmail.com") || (typeof hd === "string" && hd !== ""));
  return responde ? { correo, correoSinConfirmar: null } : { correo: null, correoSinConfirmar: correo };
}

/**
 * @param cliente para las pruebas: lo que tenga verifyIdToken
 * @returns { clienteId, verificar }, o null sin cliente. verificar(credencial) => { sub, correo, correoSinConfirmar, nombre, emitidaEn }; lanza ErrorEntrada.
 *   correo null: Google no responde por él, y queda en correoSinConfirmar. Revisa firma, destinatario, emisor y vencimiento.
 */
function crearGoogle({ clienteId }, { cliente = new OAuth2Client() } = {}) {
  if (clienteId === null) return null;
  return {
    clienteId,
    async verificar(credencial) {
      if (typeof credencial !== "string" || credencial === "" || credencial.length > LARGO_MAXIMO) throw errorGoogle();
      let datos;
      try {
        datos = (await cliente.verifyIdToken({ idToken: credencial, audience: clienteId })).getPayload();
      } catch (error) {
        // Sus mensajes pueden traer la credencial completa.
        if (FALLAS_DE_RED.includes(error.code)) throw new ErrorEntrada("No pudimos comunicarnos con Google. Intenta en un momento", 503);
        throw errorGoogle();
      }
      if (typeof datos?.sub !== "string" || datos.sub === "") throw errorGoogle();
      return {
        sub: datos.sub,
        ...leerCorreoDe(datos),
        nombre: typeof datos.name === "string" ? datos.name.trim().slice(0, 80) : "",
        emitidaEn: new Date(datos.iat * 1000),
      };
    },
  };
}

module.exports = { crearGoogle, leerGoogle };
