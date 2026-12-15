import { useState } from 'react'
import { camposProducto, prepararProducto, soloCambios } from '../../admin/datos.js'
import Aviso from '../../componentes/Aviso.jsx'
import BarraAccion from '../../componentes/BarraAccion.jsx'
import Estado from '../../componentes/Estado.jsx'
import Icono from '../../componentes/Icono.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { urlCatalogo } from '../../imagenes.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from '../admin/Boton.jsx'
import ConConsulta from '../admin/ConConsulta.jsx'
import Confirmacion from '../admin/Confirmacion.jsx'
import FormularioDatos from '../admin/FormularioDatos.jsx'
import FotoCatalogo from './FotoCatalogo.jsx'
import Horario from './Horario.jsx'
import OpcionesProducto from './OpcionesProducto.jsx'

function Producto({ producto: p, editar, cambiarFoto, cambiarOpciones, esEmpleado }) {
  const [editando, setEditando] = useState(false)
  const [conOpciones, setConOpciones] = useState(false)
  const [conHorario, setConHorario] = useState(false)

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
        <FotoCatalogo id={`foto-${p.id}`} etiqueta={`Foto de ${p.nombre}`} ruta={p.imagen} guardar={(imagen) => cambiarFoto(p.id, imagen)} />
      </li>
    )
  }
  if (conOpciones) {
    return (
      <li className="tarjeta">
        <h2>{p.nombre}</h2>
        <OpcionesProducto producto={p} guardar={(grupos) => cambiarOpciones(p.id, grupos)} alTerminar={() => setConOpciones(false)} />
      </li>
    )
  }
  if (conHorario) {
    return (
      <li className="tarjeta">
        <Horario
          className="formulario"
          inicial={p.horario}
          textos={{
            titulo: `Horario de ${p.nombre}`,
            activar: 'Venderlo solo a ciertas horas',
            sinHorario: 'Sin horario, se vende en la app siempre que tu tienda esté abierta.',
          }}
          guardar={async (horario) => {
            await editar(p.id, { horario })
            setConHorario(false)
          }}
        />
        <Boton clase="boton-secundario" onClick={() => setConHorario(false)}>Volver</Boton>
      </li>
    )
  }
  return (
    <li className="tarjeta">
      <div className="fila">
        {p.imagen && <img className="miniatura" src={urlCatalogo(p.imagen)} alt="" loading="lazy" />}
        <strong className="crece">{p.nombre}</strong>
        {p.activo ? <strong>{formatoPesos(p.precioCentavos)}</strong> : <Estado valor="BAJA">Desactivado</Estado>}
      </div>
      {p.seccion && <p className="nota">{p.seccion}</p>}
      {p.descripcion && <p>{p.descripcion}</p>}
      {p.esAlcohol && <p className="nota">Es alcohol: solo para mayores de 18 años</p>}
      {p.existencias > 0 && <p className="nota">{p.existencias === 1 ? 'Queda 1' : `Quedan ${p.existencias}`} para la app</p>}
      {p.horario && <p className="nota">En la app solo se vende a ciertas horas</p>}
      {p.noVisible && <Aviso>{p.noVisible}</Aviso>}
      {p.grupos.length > 0 && <p className="nota">Se elige: {p.grupos.map((g) => g.nombre).join(', ')}</p>}
      {!esEmpleado && <Boton clase="boton-secundario" onClick={() => setEditando(true)}>Editar {p.nombre}</Boton>}
      {!esEmpleado && <Boton clase="boton-secundario" onClick={() => setConOpciones(true)}>Opciones de {p.nombre}</Boton>}
      {!esEmpleado && <Boton clase="boton-secundario" onClick={() => setConHorario(true)}>Horario de {p.nombre}</Boton>}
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

/** El negocio maneja aquí sus productos. No se borran: se desactivan y se pueden volver a activar. Un empleado solo hace eso. */
export default function MenuNegocio({ api, esEmpleado }) {
  const consulta = useConsulta(api.obtenerProductos)
  const { recargar } = consulta
  const [alta, setAlta] = useState(false)

  async function editar(id, cambios) {
    await api.editarProducto(id, cambios)
    recargar()
  }

  async function cambiarFoto(id, imagen) {
    await api.cambiarFotoProducto(id, imagen)
    recargar()
  }

  async function cambiarOpciones(id, grupos) {
    await api.cambiarOpciones(id, grupos)
    recargar()
  }

  function abrirAlta() {
    setAlta(true)
    window.scrollTo(0, 0) // el formulario se abre arriba de la lista
  }

  return (
    <ConConsulta consulta={consulta}>
      {(productos) => (
        <>
          {!esEmpleado && productos.length > 0 && <a className="volver" href="#/restaurante/promociones"><Icono nombre="tarifas" />Promociones en la app</a>}
          {alta && (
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
          )}
          {productos.length === 0 && <Vacio icono="menu">Agrega tu primer producto para poder registrar pedidos.</Vacio>}
          <ul className="lista rejilla">
            {productos.map((p) => <Producto key={p.id} producto={p} editar={editar} cambiarFoto={cambiarFoto} cambiarOpciones={cambiarOpciones} esEmpleado={esEmpleado} />)}
          </ul>
          {!alta && !esEmpleado && (
            <BarraAccion>
              <Boton onClick={abrirAlta}>Nuevo producto</Boton>
            </BarraAccion>
          )}
        </>
      )}
    </ConConsulta>
  )
}
