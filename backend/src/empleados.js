// Qué puede hacer un empleado del negocio: atender pedidos, marcar agotados, y abrir, cerrar o pausar la tienda.
// Todo lo demás se le niega, también las rutas que se agreguen después: hay que ponerlas aquí a propósito.

const SIN_LIMITE = () => true;
/** Solo si el cuerpo no trae otra cosa. */
const solo = (...campos) => (cuerpo) => Object.keys(cuerpo ?? {}).every((c) => campos.includes(c));

const PERMITIDO = [
  ["GET", /^\/eventos$/, SIN_LIMITE],
  ["POST", /^\/push$/, SIN_LIMITE],
  ["GET", /^\/perfil$/, SIN_LIMITE],
  ["GET", /^\/menu$/, SIN_LIMITE],
  ["GET", /^\/pedidos$/, SIN_LIMITE],
  ["POST", /^\/pedidos$/, SIN_LIMITE],
  ["POST", /^\/pedidos\/cotizar$/, SIN_LIMITE],
  ["GET", /^\/pedidos\/\d+$/, SIN_LIMITE],
  ["GET", /^\/pedidos\/\d+\/ubicacion$/, SIN_LIMITE],
  ["POST", /^\/pedidos\/\d+\/(aceptar|rechazar|cancelar|listo|entregar|no-recogido|reenviar|telefono)$/, SIN_LIMITE],
  ["GET", /^\/productos$/, SIN_LIMITE],
  ["PATCH", /^\/productos\/\d+$/, solo("activo")],
  ["GET", /^\/tienda$/, SIN_LIMITE],
  ["PATCH", /^\/tienda$/, solo("abierto", "pausa")],
  ["POST", /^\/descargas$/, (cuerpo) => cuerpo?.tipo === "COMANDA"],
];

/** @param peticion { method, path, body } path: dentro de /api/restaurante */
const puedeEmpleado = ({ method, path, body }) => PERMITIDO.some(([metodo, ruta, cabe]) => metodo === method && ruta.test(path) && cabe(body));

module.exports = { puedeEmpleado };
