import { useState } from 'react'
import { camposProducto, prepararProducto, soloCambios } from '../../admin/datos.js'
import { formatoPesos } from '../../formato.js'
import Boton from './Boton.jsx'
import Confirmacion from './Confirmacion.jsx'
import FormularioDatos from './FormularioDatos.jsx'

function Producto({ producto: p, editar }) {
  const [editando, setEditando] = useState(false)

  if (editando) {
    return (
      <li className="tarjeta">
        <FormularioDatos
          campos={camposProducto(p)}
          textoGuardar="Guardar producto"
          alGuardar={async (valores) => {
            await editar(p.id, soloCambios(p, prepararProducto(valores)))
            setEditando(false)
          }}
          alCancelar={() => setEditando(false)}
        />
      </li>
    )
  }
  return (
    <li className="tarjeta">
      <div className="fila">
        <strong>{p.nombre}</strong>
        <span className={p.activo ? 'estado' : 'estado estado-inactivo'}>{p.activo ? formatoPesos(p.precioCentavos) : 'Desactivado'}</span>
      </div>
      <Boton clase="boton-secundario" onClick={() => setEditando(true)}>Editar {p.nombre}</Boton>
      <Confirmacion
        key={String(p.activo)} // se cierra cuando el cambio ya se ve
        textoAbrir={`${p.activo ? 'Desactivar' : 'Activar'} ${p.nombre}`}
        pregunta={p.activo ? 'Ya no se podrá pedir. Los pedidos anteriores no cambian.' : `Se podrá pedir a ${formatoPesos(p.precioCentavos)}.`}
        textoConfirmar={p.activo ? 'Confirmar desactivación' : 'Confirmar activación'}
        alConfirmar={() => editar(p.id, { activo: !p.activo })}
      />
    </li>
  )
}

export default function Menu({ api, restauranteId, productos, recargar }) {
  const [alta, setAlta] = useState(false)

  async function editar(productoId, cambios) {
    await api.editarProducto(restauranteId, productoId, cambios)
    recargar()
  }

  return (
    <section className="formulario" aria-label="Menú">
      <h2>Menú</h2>
      {productos.length === 0 && <p className="nota">Sin productos todavía: el restaurante no puede registrar pedidos.</p>}
      <ul className="lista rejilla">
        {productos.map((p) => <Producto key={p.id} producto={p} editar={editar} />)}
      </ul>
      {alta ? (
        <div className="tarjeta">
          <h3>Nuevo producto</h3>
          <FormularioDatos
            campos={camposProducto()}
            textoGuardar="Agregar al menú"
            alGuardar={async (valores) => {
              await api.crearProducto(restauranteId, prepararProducto(valores))
              setAlta(false)
              recargar()
            }}
            alCancelar={() => setAlta(false)}
          />
        </div>
      ) : (
        <Boton onClick={() => setAlta(true)}>Nuevo producto</Boton>
      )}
    </section>
  )
}
