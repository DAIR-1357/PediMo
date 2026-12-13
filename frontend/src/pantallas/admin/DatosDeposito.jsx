import { useState } from 'react'
import Datos from '../../componentes/Datos.jsx'
import { enGrupos } from '../../repartidor/depositos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'
import FormularioDatos from './FormularioDatos.jsx'

const campos = (d) => [
  { nombre: 'titular', etiqueta: 'Nombre del titular', inicial: d?.titular },
  { nombre: 'banco', etiqueta: 'Banco', inicial: d?.banco },
  { nombre: 'clabe', etiqueta: 'CLABE', inicial: d?.clabe ?? '', modo: 'numeric', ayuda: '18 dígitos, para transferencias' },
  { nombre: 'tarjeta', etiqueta: 'Tarjeta', inicial: d?.tarjeta ?? '', modo: 'numeric', ayuda: '16 dígitos, para depósitos en tienda. Puede quedar vacía' },
]

/** Cuenta de Pedimo donde los repartidores pagan lo que deben. */
export default function DatosDeposito({ api }) {
  const consulta = useConsulta(api.obtenerDatosDeposito)
  const [editando, setEditando] = useState(false)
  return (
    <section className="tarjeta" aria-label="Cuenta para que paguen los repartidores">
      <h2>Cuenta para que paguen los repartidores</h2>
      <ConConsulta consulta={consulta}>
        {({ datos }) =>
          editando ? (
            <FormularioDatos
              campos={campos(datos)}
              textoGuardar="Guardar cuenta"
              alCancelar={() => setEditando(false)}
              alGuardar={async (valores) => {
                await api.guardarDatosDeposito(valores)
                setEditando(false)
                consulta.recargar()
              }}
            />
          ) : (
            <>
              {datos ? (
                <Datos filas={[['Titular', datos.titular], ['Banco', datos.banco], ['CLABE', datos.clabe], ['Tarjeta', datos.tarjeta && enGrupos(datos.tarjeta)]]} />
              ) : (
                <p>Sin ella, los repartidores solo pueden pagarte en persona.</p>
              )}
              <Boton onClick={() => setEditando(true)}>{datos ? 'Cambiar cuenta' : 'Agregar cuenta'}</Boton>
            </>
          )
        }
      </ConConsulta>
    </section>
  )
}
