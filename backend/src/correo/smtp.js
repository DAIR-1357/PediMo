// Envío de códigos por correo. Nunca escribe en la consola la dirección, el código ni la respuesta del servidor de correo.

const nodemailer = require("nodemailer");
const { ErrorEnvio } = require("../mensajes/whatsapp");

const ESPERA_MAXIMA_MS = 15_000;

/** El código va también en el asunto: se lee en la notificación sin abrir el correo. */
const redactar = (codigo) => ({
  subject: `${codigo} es tu código de Pedimo`,
  text: [
    `Tu código para entrar a Pedimo es ${codigo}.`,
    "Sirve durante 10 minutos. No lo compartas con nadie: Pedimo nunca te lo va a pedir.",
    "Si tú no lo pediste, ignora este correo. Nadie puede entrar a tu cuenta sin él.",
  ].join("\n\n"),
});

/** @returns ({ correo, codigo }) => Promise, que lanza ErrorEnvio */
function crearEnvioSmtp({ host, puerto, usuario, contrasena, remitente }, { crearTransporte = nodemailer.createTransport } = {}) {
  const transporte = crearTransporte({
    host,
    port: puerto,
    secure: puerto === 465, // los demás puertos empiezan sin cifrar y cambian a TLS antes de mandar la contraseña
    requireTLS: puerto !== 465,
    auth: { user: usuario, pass: contrasena },
    connectionTimeout: ESPERA_MAXIMA_MS,
    greetingTimeout: ESPERA_MAXIMA_MS,
    socketTimeout: ESPERA_MAXIMA_MS,
  });
  return async ({ correo, codigo }) => {
    try {
      await transporte.sendMail({ from: remitente, to: { name: "", address: correo }, ...redactar(codigo) });
    } catch (error) {
      // El mensaje original puede traer la dirección.
      throw new ErrorEnvio(`SMTP ${error.responseCode ?? error.code ?? "sin respuesta"}`);
    }
  };
}

/** @returns ({ correo, codigo }) => Promise, que lanza ErrorEnvio; o null si están apagados */
function crearEnvioCorreo(correos, { escribir = console.log, ...opciones } = {}) {
  if (correos.modo === "apagado") return null;
  if (correos.modo === "simulado") return async ({ correo, codigo }) => escribir(`[Correo simulado] Código para ${correo}: ${codigo}`);
  return crearEnvioSmtp(correos, opciones);
}

module.exports = { crearEnvioCorreo, crearEnvioSmtp };
