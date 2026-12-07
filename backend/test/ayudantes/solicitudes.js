// Solicitudes de ejemplo, completas y válidas. También las usa el arnés del frontend.

/** JPEG mínimo para el servidor, que solo revisa el principio y el final. Cada texto da una foto distinta. */
const imagen = (texto = "foto") => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(texto), Buffer.from([0xff, 0xd9])]).toString("base64");

const fotos = (...tipos) => tipos.map((tipo) => ({ tipo, imagen: imagen(tipo) }));
const INE = ["INE_FRENTE", "INE_REVERSO"];

const enBicicleta = (datos) => ({
  tipo: "REPARTIDOR", nombre: "Rosa", telefono: "747 111 2233", fechaNacimiento: "1995-03-10", tipoVehiculo: "BICICLETA",
  aceptaAviso: true, fotos: fotos(...INE), ...datos,
});
const enMotocicleta = (datos) => ({
  ...enBicicleta(), tipoVehiculo: "MOTOCICLETA", vehiculoPropio: true, tieneLicencia: true, placas: "abc-12 d",
  licenciaVence: "2099-01-01", seguroVence: "2099-02-01",
  fotos: fotos(...INE, "LICENCIA_FRENTE", "LICENCIA_REVERSO", "POLIZA_SEGURO"), ...datos,
});
const deNegocio = (datos) => ({
  tipo: "RESTAURANTE", nombre: "Fonda Rosa", giro: "Comida", direccion: "Centro 8", contacto: "Rosa", telefono: "7471112233",
  ubicacion: { latitud: 17.5612345, longitud: -99.3 }, aceptaAviso: true, fotos: fotos(...INE, "NEGOCIO"), ...datos,
});

module.exports = { imagen, fotos, enBicicleta, enMotocicleta, deNegocio };
