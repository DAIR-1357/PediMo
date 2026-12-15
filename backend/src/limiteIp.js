// Límite de intentos por dirección IP. En memoria: sirve con un solo proceso de Node, como tiempoReal.js.
// Los límites son holgados: con datos móviles, varios teléfonos del pueblo pueden salir por la misma IP.
// Detrás de un proxy hay que decir cuántos hay (PEDIMO_PROXIES); si no, todos compartirían la IP del proxy.

const { ErrorEntrada } = require("./entrada");

const MINUTO_MS = 60_000;
/** Al entrar solo cuentan los fallidos. */
const LIMITES_IP = Object.freeze({
  sesion: { maximo: 30, minutos: 15, mensaje: "Hay muchos intentos desde tu conexión. Espera 15 minutos e intenta otra vez" },
  codigo: { maximo: 10, minutos: 60, mensaje: "Ya se pidieron muchos códigos desde tu conexión. Intenta en una hora" },
  // Que una sola conexión no gaste los de todos (maximoTotal de codigos.js).
  codigoDia: { maximo: 30, minutos: 24 * 60, mensaje: "Ya se pidieron muchos códigos desde tu conexión. Intenta mañana" },
  // Los de correo van aparte: no cuestan, y no deben gastar los de WhatsApp.
  codigoCorreo: { maximo: 15, minutos: 60, mensaje: "Ya se pidieron muchos códigos desde tu conexión. Intenta en una hora" },
  codigoCorreoDia: { maximo: 60, minutos: 24 * 60, mensaje: "Ya se pidieron muchos códigos desde tu conexión. Intenta mañana" },
  // Formulario de la página pública.
  contacto: { maximo: 5, minutos: 60, mensaje: "Ya recibimos varios mensajes desde tu conexión. Intenta en una hora" },
  contactoDia: { maximo: 15, minutos: 24 * 60, mensaje: "Ya recibimos varios mensajes desde tu conexión. Intenta mañana" },
  busqueda: { maximo: 120, minutos: 1, mensaje: "Hay muchas búsquedas desde tu conexión. Espera un minuto" },
});
const MAXIMO_LLAVES = 20_000; // que una lluvia de direcciones no llene la memoria

/** Las de IPv6 se agrupan por su red /64: a una sola casa se le dan todas. */
function llaveDe(ip = "") {
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (v4) return v4[1];
  const [inicio, fin] = ip.toLowerCase().split("::");
  const grupos = inicio.split(":").filter(Boolean);
  if (fin !== undefined) {
    const finales = fin.split(":").filter(Boolean);
    while (grupos.length + finales.length < 8) grupos.push("0");
    grupos.push(...finales);
  }
  return grupos.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

/** Cuenta intentos por llave en una ventana que se recorre. @param maximo intentos por ventana */
function crearContador({ maximo, minutos }) {
  const intentos = new Map(); // llave → horas, de la más antigua a la más nueva
  const ventanaMs = minutos * MINUTO_MS;

  function vigentes(llave, t) {
    const desde = t - ventanaMs;
    const lista = (intentos.get(llave) ?? []).filter((hora) => hora > desde);
    if (lista.length === 0) intentos.delete(llave);
    else intentos.set(llave, lista);
    return lista;
  }

  return {
    /** Cuenta uno. @returns función que lo descuenta, o null si ya llegó al máximo */
    contar(llave, instante) {
      const t = instante.getTime();
      if (vigentes(llave, t).length >= maximo) return null;
      if (!intentos.has(llave) && intentos.size >= MAXIMO_LLAVES) {
        for (const otra of [...intentos.keys()]) vigentes(otra, t);
        if (intentos.size >= MAXIMO_LLAVES) intentos.delete(intentos.keys().next().value);
      }
      intentos.set(llave, [...(intentos.get(llave) ?? []), t]);
      return () => {
        const lista = intentos.get(llave);
        const i = lista?.indexOf(t) ?? -1;
        if (i >= 0) lista.splice(i, 1);
      };
    },
    olvidar: (llave) => void intentos.delete(llave),
  };
}

function crearLimiteIp({ maximo, minutos, mensaje, ahora = () => new Date() }) {
  const contador = crearContador({ maximo, minutos });
  return {
    /** Cuenta uno y lanza 429 si ya pasó del máximo. @returns función que lo descuenta */
    contar(ip) {
      const descontar = contador.contar(llaveDe(ip), ahora());
      if (descontar === null) throw new ErrorEntrada(mensaje, 429);
      return descontar;
    },
  };
}

/** Límite por hora y por día de los códigos. @returns (ip) => cuenta uno; lanza 429 si pasó de cualquiera de los dos */
function crearLimiteCodigos(limite, limiteDia, ahora) {
  const porHora = crearLimiteIp({ ...limite, ahora });
  const porDia = crearLimiteIp({ ...limiteDia, ahora });
  return (ip) => {
    const descontar = porHora.contar(ip);
    try {
      porDia.contar(ip);
    } catch (error) {
      descontar();
      throw error;
    }
  };
}

module.exports = { LIMITES_IP, crearContador, crearLimiteCodigos, crearLimiteIp, llaveDe };
