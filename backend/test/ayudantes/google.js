// Google de mentira para las pruebas de rutas: la credencial es el JSON de los datos que firmaría Google.
// Que se revisen la firma, el destinatario y el vencimiento se prueba en test/google.test.js.

const { crearGoogle } = require("../../src/google");

const GOOGLE_PRUEBA = crearGoogle(
  { clienteId: "prueba.apps.googleusercontent.com" },
  { cliente: { verifyIdToken: async ({ idToken }) => ({ getPayload: () => JSON.parse(idToken) }) } }
);

/** @param emitidaEn hora a la que eligió su cuenta */
const credencialGoogle = ({ sub = "google-1", correo = "ana@gmail.com", nombre = "Ana de Google", emitidaEn, ...mas } = {}) =>
  JSON.stringify({ sub, email: correo, email_verified: true, name: nombre, iat: Math.floor((emitidaEn ?? new Date()).getTime() / 1000), ...mas });

module.exports = { GOOGLE_PRUEBA, credencialGoogle };
