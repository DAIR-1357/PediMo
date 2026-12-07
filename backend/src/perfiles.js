// Datos del repartidor, su vehículo y el negocio: validación y presentación. Funciones puras.
// hoy: día en México, a medianoche UTC (diaMexico).

const { ErrorEntrada, fechaISO, leerDia, leerTexto } = require("./entrada");

const EDAD_MINIMA = 18;
const EDAD_MAXIMA = 100;
const TIPOS_VEHICULO = ["MOTOCICLETA", "BICICLETA"];
// Rectángulo que contiene a México: detecta coordenadas invertidas o en cero.
const LIMITES = { latitud: [14.5, 32.8], longitud: [-118.5, -86.7] };

/** Años cumplidos. Quien nació un 29 de febrero los cumple el 1 de marzo en años no bisiestos. */
function calcularEdad(nacimiento, hoy) {
  const faltaCumplir =
    hoy.getUTCMonth() < nacimiento.getUTCMonth() ||
    (hoy.getUTCMonth() === nacimiento.getUTCMonth() && hoy.getUTCDate() < nacimiento.getUTCDate());
  return hoy.getUTCFullYear() - nacimiento.getUTCFullYear() - (faltaCumplir ? 1 : 0);
}

function leerFecha(valor, nombre) {
  if (typeof valor !== "string" || valor === "") throw new ErrorEntrada(`Falta ${nombre}`);
  return leerDia(valor);
}

function leerNacimiento(valor, hoy) {
  const fechaNacimiento = leerFecha(valor, "la fecha de nacimiento");
  const edad = calcularEdad(fechaNacimiento, hoy);
  if (edad > EDAD_MAXIMA || fechaNacimiento > hoy) throw new ErrorEntrada("Revisa la fecha de nacimiento");
  if (edad < EDAD_MINIMA) throw new ErrorEntrada(`Para ser repartidor debes tener ${EDAD_MINIMA} años cumplidos`);
  return fechaNacimiento;
}

/** Vence al terminar ese día. */
const estaVencido = (vence, hoy) => vence < hoy;

function exigirVigentes({ licenciaVence, seguroVence }, hoy, status = 400) {
  if (estaVencido(licenciaVence, hoy)) throw new ErrorEntrada("La licencia está vencida", status);
  if (estaVencido(seguroVence, hoy)) throw new ErrorEntrada("El seguro está vencido", status);
}

/** Mayúsculas, sin espacios ni guiones. */
function leerPlacas(valor) {
  const placas = leerTexto(valor, "las placas", 20).toUpperCase().replace(/[\s-]/g, "");
  if (!/^[A-Z0-9]{5,8}$/.test(placas)) throw new ErrorEntrada("Escribe las placas con letras y números, por ejemplo ABC12D");
  return placas;
}

/** En bicicleta no se guarda nada de licencia, seguro ni placas aunque lleguen. */
function leerSolicitudRepartidor(c, hoy) {
  const fechaNacimiento = leerNacimiento(c.fechaNacimiento, hoy);
  const { tipoVehiculo } = c;
  if (!TIPOS_VEHICULO.includes(tipoVehiculo)) throw new ErrorEntrada("Elige si repartirás en motocicleta o bicicleta");
  if (tipoVehiculo === "BICICLETA") return { fechaNacimiento, tipoVehiculo };
  if (typeof c.vehiculoPropio !== "boolean") throw new ErrorEntrada("Indica si la moto es tuya");
  if (c.tieneLicencia !== true) {
    throw new ErrorEntrada("Para repartir en motocicleta necesitas licencia. Sin ella puedes unirte en bicicleta");
  }
  const datos = {
    placas: leerPlacas(c.placas),
    licenciaVence: leerFecha(c.licenciaVence, "cuándo vence la licencia"),
    seguroVence: leerFecha(c.seguroVence, "cuándo vence el seguro"),
  };
  exigirVigentes(datos, hoy);
  return { fechaNacimiento, tipoVehiculo, vehiculoPropio: c.vehiculoPropio, ...datos };
}

const leerGiro = (valor) => leerTexto(valor, "el giro del negocio", 60);

function leerUbicacion(valor) {
  if (valor === undefined || valor === null) throw new ErrorEntrada("Marca en el mapa dónde está el negocio");
  const campos = Object.entries(LIMITES).map(([campo, [minimo, maximo]]) => {
    const n = valor[campo];
    if (typeof n !== "number" || !(n >= minimo && n <= maximo)) throw new ErrorEntrada("La ubicación debe estar en México");
    return [campo, n.toFixed(6)];
  });
  return Object.fromEntries(campos);
}

/** Características del vehículo que el repartidor escribe en su perfil. */
function leerVehiculo(c, tipoVehiculo) {
  if (tipoVehiculo === null) return {}; // alta manual, sin vehículo registrado
  const vehiculoColor = leerTexto(c.color, "el color", 40);
  if (tipoVehiculo === "MOTOCICLETA") {
    return { vehiculoMarca: leerTexto(c.marca, "la marca", 40), vehiculoModelo: leerTexto(c.modelo, "el modelo", 40), vehiculoColor };
  }
  const sinMarca = c.marca === undefined || c.marca === null || (typeof c.marca === "string" && c.marca.trim() === "");
  return { vehiculoMarca: sinMarca ? null : leerTexto(c.marca, "la marca", 40), vehiculoColor };
}

const presentarFecha = (fecha) => (fecha ? fechaISO(fecha) : null);

/** Documentos y vehículo de una solicitud o un repartidor. Para el administrador. */
function presentarDatosRepartidor(r, hoy) {
  return {
    fechaNacimiento: presentarFecha(r.fechaNacimiento),
    edad: r.fechaNacimiento ? calcularEdad(r.fechaNacimiento, hoy) : null,
    tipoVehiculo: r.tipoVehiculo,
    vehiculoPropio: r.vehiculoPropio,
    placas: r.placas,
    licenciaVence: presentarFecha(r.licenciaVence),
    seguroVence: presentarFecha(r.seguroVence),
    licenciaVencida: r.licenciaVence !== null && estaVencido(r.licenciaVence, hoy),
    seguroVencido: r.seguroVence !== null && estaVencido(r.seguroVence, hoy),
  };
}

const presentarNegocio = ({ giro, latitud, longitud }) => ({
  giro,
  ubicacion: latitud === null ? null : { latitud: Number(latitud), longitud: Number(longitud) },
});

module.exports = {
  calcularEdad, exigirVigentes, leerFecha, leerPlacas, leerSolicitudRepartidor, leerGiro, leerUbicacion, leerVehiculo,
  presentarFecha, presentarDatosRepartidor, presentarNegocio,
};
