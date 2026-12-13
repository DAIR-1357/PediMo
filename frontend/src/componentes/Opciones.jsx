import { textoOpciones } from '../opciones.js'

/** Lo elegido en un producto, debajo de su nombre. No muestra nada si no eligió. */
export default function Opciones({ opciones }) {
  const texto = textoOpciones(opciones)
  return texto && <span className="nota nota-producto">{texto}</span>
}
