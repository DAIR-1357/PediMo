// Lectura y validación de datos de entrada, compartida por las rutas del restaurante y del administrador.

const ID_MAXIMO = 2147483647; // Int de PostgreSQL

class ErrorEntrada extends Error {
  constructor(mensaje, status = 400, datos = {}) {
    super(mensaje);
    this.status = status;
    this.datos = datos; // campos extra de la respuesta
  }
}

function fechaISO(fecha) {
  return fecha.toISOString().slice(0, 10);
}

/** PostgreSQL y Prisma fallan con años muy lejanos. El margen alcanza para sumar o restar semanas. */
const esFechaPosible = (fecha) => fecha.getUTCFullYear() >= 1000 && fecha.getUTCFullYear() < 2200;

function leerDia(texto) {
  if (typeof texto !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    throw new ErrorEntrada("El día debe tener formato AAAA-MM-DD");
  }
  const fecha = new Date(`${texto}T00:00:00.000Z`);
  if (!esFechaPosible(fecha) || fechaISO(fecha) !== texto) throw new ErrorEntrada(`Fecha inválida: ${texto}`);
  return fecha;
}

/** @param {string} de a quién pertenece el id, para el mensaje: "del pedido" */
function leerId(texto, de) {
  if (!/^[1-9]\d{0,9}$/.test(texto) || Number(texto) > ID_MAXIMO) {
    throw new ErrorEntrada(`El id ${de} debe ser un entero positivo`);
  }
  return Number(texto);
}

function leerUuid(texto) {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(texto)) throw new ErrorEntrada("El id de la foto no es válido");
  return texto;
}

function leerTexto(valor, nombre, maximo) {
  // Un emoji partido al recortar el texto tampoco se puede guardar: queda como �.
  const texto = typeof valor === "string" ? valor.toWellFormed().trim() : "";
  if (texto === "") throw new ErrorEntrada(`Falta ${nombre}`);
  // PostgreSQL no acepta el carácter nulo en textos.
  if (texto.length > maximo || texto.includes("\0")) throw new ErrorEntrada(`Es inválido o muy largo: ${nombre}`);
  return texto;
}

/** En minúsculas y sin espacios alrededor. Que exista lo comprueba el código que se le envía. */
function leerCorreo(valor) {
  const correo = typeof valor === "string" ? valor.trim().toLowerCase() : "";
  if (correo === "") throw new ErrorEntrada("Escribe tu correo");
  if (correo.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(correo)) {
    throw new ErrorEntrada("Ese correo no es válido. Revísalo");
  }
  return correo;
}

/** Acepta espacios, guiones, paréntesis y +52; devuelve solo los 10 dígitos. */
function leerDigitosTelefono(valor) {
  const limpio = typeof valor === "string" ? valor.replace(/[\s().+-]/g, "") : "";
  const partes = /^(?:521?)?(\d{10})$/.exec(limpio);
  if (!partes) throw new ErrorEntrada("El teléfono debe tener 10 dígitos");
  return partes[1];
}

/** Para guardarlo. También rechaza los que no pueden existir: empiezan con 0 o repiten un solo dígito. */
function leerTelefono(valor) {
  const telefono = leerDigitosTelefono(valor);
  if (/^0|^(\d)\1{9}$/.test(telefono)) throw new ErrorEntrada("Ese teléfono no existe. Revisa el número");
  return telefono;
}

/** Desde dónde se entra. Sin origen es la web: así entran las versiones anteriores. */
function leerOrigen(origen = "WEB") {
  if (origen !== "WEB" && origen !== "APP") throw new ErrorEntrada("origen debe ser WEB o APP");
  return origen;
}

module.exports = { ID_MAXIMO, ErrorEntrada, esFechaPosible, fechaISO, leerDia, leerId, leerUuid, leerTexto, leerCorreo, leerTelefono, leerOrigen };
