// Datos de las plantillas aprobadas en Meta. Los textos completos están en docs/whatsapp.md: si cambia el orden
// o la cantidad de parámetros, hay que cambiar también la plantilla. La clave no va aquí, sino en la página del botón.

const { aPesos } = require("../calculos/dinero");
const { montosPedido } = require("../calculos/montosPedido");

const IDIOMA = "es_MX";
const PLANTILLAS = { REGISTRO: "pedido_registrado", REPARTIDOR: "pedido_con_repartidor" };
const PLANTILLA_CODIGO = "codigo_verificacion";
const MAX_PRODUCTOS = 300;
const FINAL = " y más";

/** Meta rechaza parámetros con saltos de línea, tabuladores o varios espacios seguidos. */
const limpiar = (texto) => texto.replace(/\s+/g, " ").trim();

/** "2 × Taco, 1 × Refresco". Si no cabe, termina con "y más". */
function resumirProductos(productos, maximo = MAX_PRODUCTOS) {
  const partes = productos.map((p) => limpiar(`${p.cantidad} × ${p.producto.nombre}`));
  const completo = partes.join(", ");
  if (completo.length <= maximo) return completo;
  let resumen = "";
  for (const parte of partes) {
    const siguiente = resumen === "" ? parte : `${resumen}, ${parte}`;
    if (siguiente.length + FINAL.length > maximo) break;
    resumen = siguiente;
  }
  return (resumen || partes[0].slice(0, maximo - FINAL.length)) + FINAL;
}

/**
 * Función pura.
 * @param pedido con restaurante, repartidor y productos (cada uno con su producto)
 * @returns {{plantilla:string, parametros:string[]}}
 */
function armarMensaje(tipo, pedido) {
  const negocio = limpiar(pedido.restaurante.nombre);
  const parametros =
    tipo === "REGISTRO"
      ? [
          limpiar(pedido.clienteNombre),
          negocio,
          String(pedido.id),
          resumirProductos(pedido.productos),
          `$${aPesos(montosPedido(pedido).totalCobrarCentavos)}`,
        ]
      : [limpiar(pedido.repartidor.nombre), String(pedido.id), negocio];
  return { plantilla: PLANTILLAS[tipo], parametros };
}

module.exports = { IDIOMA, PLANTILLA_CODIGO, armarMensaje, resumirProductos };
