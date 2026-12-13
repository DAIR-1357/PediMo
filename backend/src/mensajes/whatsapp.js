// Envío por WhatsApp Business Cloud API de Meta. Nunca escribe en la consola el teléfono, el token ni la respuesta.

const { IDIOMA, PLANTILLA_CODIGO } = require("./textos");

const URL_META = "https://graph.facebook.com/v27.0";
const ESPERA_MAXIMA_MS = 15_000;
// Meta responde 400 también en fallas pasajeras: límites de envío y errores internos.
const CODIGOS_PASAJEROS = [1, 2, 4, 80007, 130429, 131000, 131016, 131048, 131056];

/** El mensaje solo lleva un código, porque se guarda en la base. definitivo: reintentar no sirve. */
class ErrorEnvio extends Error {
  constructor(mensaje, definitivo = false) {
    super(mensaje);
    this.name = "ErrorEnvio";
    this.definitivo = definitivo;
  }
}

function cuerpoDe({ idMensaje, telefono, token, plantilla, parametros }) {
  const texto = (valor) => ({ type: "text", text: valor });
  return {
    messaging_product: "whatsapp",
    to: `52${telefono}`,
    type: "template",
    // Vuelve en los avisos de entrega, aunque la respuesta de este envío se pierda.
    // Los códigos no llevan: no están en mensajes_cliente.
    ...(idMensaje === undefined ? {} : { biz_opaque_callback_data: String(idMensaje) }),
    template: {
      name: plantilla,
      language: { code: IDIOMA },
      components: [
        { type: "body", parameters: parametros.map(texto) },
        { type: "button", sub_type: "url", index: "0", parameters: [texto(token)] },
      ],
    },
  };
}

/** @returns envio => Promise<{idMeta}>. Lanza ErrorEnvio. */
function crearEnvioMeta({ token, idNumero }, { fetch = (...args) => globalThis.fetch(...args) } = {}) {
  return async (envio) => {
    let respuesta;
    let datos;
    try {
      respuesta = await fetch(`${URL_META}/${idNumero}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(cuerpoDe(envio)),
        signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
      });
      datos = await respuesta.json().catch(() => null);
    } catch {
      throw new ErrorEnvio("Sin respuesta de Meta");
    }
    const idMeta = datos?.messages?.[0]?.id;
    if (respuesta.ok && typeof idMeta === "string") return { idMeta };
    const codigo = Number.isInteger(datos?.error?.code) ? datos.error.code : null;
    throw new ErrorEnvio(
      `Meta ${respuesta.status}${codigo === null ? "" : `, código ${codigo}`}`,
      respuesta.status === 400 && !CODIGOS_PASAJEROS.includes(codigo)
    );
  };
}

/** Solo desarrollo: en lugar de enviar, escribe el enlace que recibiría el cliente. */
function crearEnvioSimulado({ urlApp }, { escribir = console.log } = {}) {
  return async ({ token, plantilla, parametros }) => {
    escribir(`[WhatsApp simulado] ${plantilla}: ${parametros.join(" | ")}\n  ${urlApp}/#/pedido/${token}`);
    return { idMeta: null };
  };
}

const crearEnvio = (mensajes) => (mensajes.modo === "meta" ? crearEnvioMeta(mensajes) : crearEnvioSimulado(mensajes));

/**
 * Envío de códigos de verificación. La plantilla de autenticación lleva el código en el texto y en el botón de copiar.
 * @returns ({ telefono, codigo }) => Promise, que lanza ErrorEnvio; o null si los mensajes están apagados
 */
function crearEnvioCodigo(mensajes, { escribir = console.log, ...opciones } = {}) {
  if (mensajes.modo === "apagado") return null;
  if (mensajes.modo === "simulado") {
    return async ({ telefono, codigo }) => escribir(`[WhatsApp simulado] Código para ${telefono}: ${codigo}`);
  }
  const enviar = crearEnvioMeta(mensajes, opciones);
  return ({ telefono, codigo }) => enviar({ telefono, token: codigo, plantilla: PLANTILLA_CODIGO, parametros: [codigo] });
}

module.exports = { ErrorEnvio, crearEnvio, crearEnvioCodigo, crearEnvioMeta, crearEnvioSimulado };
