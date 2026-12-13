import { catalogo } from '../../cliente/api.js'
import { avisoDeRearmado, rearmarCarrito, TERMINADOS } from '../../cliente/volverAPedir.js'
import Confirmacion from '../admin/Confirmacion.jsx'
import { useAccion } from '../useAccion.js'

/**
 * Llena el carrito con un pedido terminado, a los precios de hoy. El cliente lo revisa antes de pedir.
 * @param alRearmar (carrito, aviso) aviso puede ser null
 */
export default function VolverAPedir({ pedido: p, carrito, alRearmar }) {
  const { ocupado, error, ejecutar } = useAccion()
  if (!TERMINADOS.includes(p.estado)) return null

  async function rearmar() {
    const negocio = await catalogo.obtenerNegocio(p.negocio.id)
    const resultado = rearmarCarrito(p.productos, negocio)
    if (resultado.carrito.negocio === null) throw new Error('Nada de este pedido se puede agregar hoy. Elige otra vez en el menú del negocio.')
    alRearmar(resultado.carrito, avisoDeRearmado(resultado, negocio.abierto || negocio.programable))
  }

  if (carrito.negocio !== null) {
    return (
      <Confirmacion
        textoAbrir="Volver a pedir"
        pregunta={`Se cambiará lo que ya tienes en tu carrito, de ${carrito.negocio.nombre}.`}
        textoConfirmar="Cambiar carrito"
        alConfirmar={rearmar}
      />
    )
  }
  return (
    <>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={() => ejecutar(rearmar)}>Volver a pedir</button>
    </>
  )
}
