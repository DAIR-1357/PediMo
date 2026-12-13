// Envío por Firebase Cloud Messaging (API HTTP v1). Nunca escribe en la consola el token del teléfono ni la clave.

const crypto = require("node:crypto");
const { DISPONIBLES } = require("./destinos");

const URL_ACCESO = "https://oauth2.googleapis.com/token";
const PERMISO = "https://www.googleapis.com/auth/firebase.messaging";
const ESPERA_MAXIMA_MS = 10_000;
const MARGEN_MS = 5 * 60 * 1000;
// Un pedido suele tomarse en minutos: un aviso más viejo ya no sirve.
const VIGENCIA_AVISO = "600s";
// El teléfono ya no tiene la app, o su token es de otro proyecto.
const TOKEN_INSERVIBLE = ["UNREGISTERED", "SENDER_ID_MISMATCH"];

/** inservible: hay que olvidar ese teléfono. */
class ErrorAviso extends Error {
  constructor(mensaje, inservible = false) {
    super(mensaje);
    this.name = "ErrorAviso";
    this.inservible = inservible;
  }
}

/** Petición firmada con la clave de la cuenta de servicio, que Google cambia por un acceso de una hora. */
function firmarPeticion({ correo, clave }, ahoraMs) {
  const segundos = Math.floor(ahoraMs / 1000);
  const codificar = (objeto) => Buffer.from(JSON.stringify(objeto)).toString("base64url");
  const contenido = { iss: correo, scope: PERMISO, aud: URL_ACCESO, iat: segundos, exp: segundos + 3600 };
  const texto = `${codificar({ alg: "RS256", typ: "JWT" })}.${codificar(contenido)}`;
  return `${texto}.${crypto.sign("RSA-SHA256", Buffer.from(texto), clave).toString("base64url")}`;
}

/** @returns ({ tokenPush, titulo, texto, etiqueta?, ruta? }) => Promise. Lanza ErrorAviso. Ver destinos.js. */
function crearEnvioFirebase(cuenta, { fetch = (...args) => globalThis.fetch(...args), reloj = Date.now } = {}) {
  let acceso = null; // { valor: Promise<string>, venceMs }

  async function pedir(url, opciones) {
    try {
      const respuesta = await fetch(url, { method: "POST", signal: AbortSignal.timeout(ESPERA_MAXIMA_MS), ...opciones });
      return { respuesta, datos: await respuesta.json().catch(() => null) };
    } catch {
      throw new ErrorAviso("Sin respuesta de Google");
    }
  }

  async function pedirAcceso() {
    const body = new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: firmarPeticion(cuenta, reloj()),
    });
    const { respuesta, datos } = await pedir(URL_ACCESO, { body });
    if (!respuesta.ok || typeof datos?.access_token !== "string") throw new ErrorAviso(`Google no dio acceso (${respuesta.status})`);
    return datos.access_token;
  }

  // Guarda la promesa: varios avisos a la vez comparten un solo acceso.
  function leerAcceso() {
    if (acceso === null || acceso.venceMs <= reloj()) {
      const nuevo = { valor: pedirAcceso(), venceMs: reloj() + 3600_000 - MARGEN_MS };
      acceso = nuevo;
      nuevo.valor.catch(() => {
        if (acceso === nuevo) acceso = null;
      });
    }
    return acceso.valor;
  }

  return async ({ tokenPush, titulo, texto, etiqueta = DISPONIBLES.etiqueta, ruta = DISPONIBLES.ruta }) => {
    const autorizacion = await leerAcceso();
    const message = {
      token: tokenPush,
      notification: { title: titulo, body: texto },
      data: { ruta }, // la abre la app al tocar el aviso
      // El canal lo crea la app (frontend/src/avisos.js). Con la misma etiqueta, cada aviso reemplaza al anterior y vuelve a
      // sonar: si se acumularan, Android los agrupa y al tocar el grupo no se abre ninguna ruta.
      android: { priority: "HIGH", ttl: VIGENCIA_AVISO, notification: { channel_id: "pedidos", tag: etiqueta } },
    };
    const { respuesta, datos } = await pedir(`https://fcm.googleapis.com/v1/projects/${cuenta.proyecto}/messages:send`, {
      headers: { Authorization: `Bearer ${autorizacion}`, "Content-Type": "application/json" },
      body: JSON.stringify({ message }),
    });
    if (respuesta.ok) return;
    if (respuesta.status === 401) acceso = null;
    const codigo = datos?.error?.details?.find?.((d) => typeof d?.errorCode === "string")?.errorCode ?? null;
    throw new ErrorAviso(`Firebase ${respuesta.status}${codigo === null ? "" : `, ${codigo}`}`, TOKEN_INSERVIBLE.includes(codigo));
  };
}

/** Solo desarrollo: escribe el aviso en la consola. */
const crearEnvioSimulado = ({ escribir = console.log } = {}) => async ({ titulo, texto }) => escribir(`[Aviso simulado] ${titulo}: ${texto}`);

/** null si están apagados. */
function crearEnvioAvisos(avisos) {
  if (avisos.modo === "firebase") return crearEnvioFirebase(avisos);
  return avisos.modo === "simulado" ? crearEnvioSimulado() : null;
}

module.exports = { ErrorAviso, crearEnvioAvisos, crearEnvioFirebase };
