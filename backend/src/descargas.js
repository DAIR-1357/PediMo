// Archivos que el negocio baja o imprime con un enlace: /api/descargas/<token>. La app de Android no puede guardar archivos
// ni imprimir desde su página: el enlace se abre en el navegador, que no tiene la sesión. Por eso el token al azar, que vence.
// Solo en memoria, como tiempoReal.js: sirve con un solo proceso de Node. Si se reinicia, el negocio lo pide otra vez.

const { generarToken } = require("./sesiones");

const VIGENCIA_MS = 5 * 60_000;
// Al pasar de cualquiera de los dos, se quitan los más viejos.
const MAX_ARCHIVOS = 200;
const MAX_BYTES = 50 * 1024 * 1024;

function crearDescargas({ ahora = () => new Date() } = {}) {
  const archivos = new Map(); // token → { nombre, tipo, contenido (Buffer), encabezados, venceEn }, del más viejo al más nuevo

  return {
    /**
     * @param archivo { nombre, tipo, contenido, encabezados? } nombre: null se muestra en lugar de bajarse
     * @returns la ruta que abre el navegador
     */
    guardar(archivo) {
      const instante = ahora().getTime();
      const contenido = Buffer.from(archivo.contenido);
      let bytes = [...archivos.values()].reduce((total, a) => total + a.contenido.length, contenido.length);
      for (const [token, viejo] of archivos) {
        if (viejo.venceEn > instante && archivos.size < MAX_ARCHIVOS && bytes <= MAX_BYTES) break;
        archivos.delete(token);
        bytes -= viejo.contenido.length;
      }
      const token = generarToken();
      archivos.set(token, { ...archivo, contenido, venceEn: instante + VIGENCIA_MS });
      return `/api/descargas/${token}`;
    },

    /** null si no existe o ya venció. Se puede abrir más de una vez: algunos navegadores piden el archivo dos veces. */
    leer(token) {
      const archivo = archivos.get(token);
      return archivo && archivo.venceEn > ahora().getTime() ? archivo : null;
    },
  };
}

module.exports = { crearDescargas, VIGENCIA_MS, MAX_ARCHIVOS, MAX_BYTES };
