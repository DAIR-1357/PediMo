import { useState } from 'react'
import { camposProducto, prepararProducto, soloCambios } from '../../admin/datos.js'
import { formatoPesos } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from '../admin/Boton.jsx'
import ConConsulta from '../admin/ConConsulta.jsx'
import Confirmacion from '../admin/Confirmacion.jsx'
import FormularioDatos from '../admin/FormularioDatos.jsx'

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

/** El negocio maneja aquí sus productos. No se borran: se desactivan y se pueden volver a activar. */
export default function MenuNegocio({ api }) {
  const consulta = useConsulta(api.obtenerProductos)
  const { recargar } = consulta
  const [alta, setAlta] = useState(false)

  async function editar(id, cambios) {
    await api.editarProducto(id, cambios)
    recargar()
  }

  return (
    <ConConsulta consulta={consulta}>
      {(productos) => (
        <>
          {alta ? (
            <section className="tarjeta" aria-labelledby="titulo-alta">
              <h2 id="titulo-alta">Nuevo producto</h2>
              <FormularioDatos
                campos={camposProducto()}
                textoGuardar="Agregar al menú"
                alGuardar={async (valores) => {
                  await api.crearProducto(prepararProducto(valores))
                  setAlta(false)
                  recargar()
                }}
                alCancelar={() => setAlta(false)}
              />
            </section>
          ) : (
            <Boton onClick={() => setAlta(true)}>Nuevo producto</Boton>
          )}
          {productos.length === 0 && <p className="vacio">Agrega tu primer producto para poder registrar pedidos.</p>}
          <ul className="lista rejilla">
            {productos.map((p) => <Producto key={p.id} producto={p} editar={editar} />)}
          </ul>
        </>
      )}
    </ConConsulta>
  )
}
