import { useState } from 'react'
import Datos from '../../componentes/Datos.jsx'
import { formatoFecha } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'
import FormularioDatos from './FormularioDatos.jsx'

const campos = (s) => [
  { nombre: 'aseguradora', etiqueta: 'Aseguradora', inicial: s?.aseguradora },
  { nombre: 'poliza', etiqueta: 'Número de póliza', inicial: s?.poliza },
  { nombre: 'telefono', etiqueta: 'Teléfono para accidentes', inicial: s?.telefono, modo: 'tel', ayuda: '10 dígitos' },
  { nombre: 'venceEn', etiqueta: 'Vigente hasta', inicial: s?.venceEn, tipo: 'date' },
  { nombre: 'pasos', etiqueta: 'Qué hacer en un accidente', inicial: s?.pasos, largo: true },
]

/** Seguro de accidentes de los repartidores. Lo ven en su perfil mientras esté vigente. */
export default function SeguroAdmin({ api }) {
  const consulta = useConsulta(api.obtenerSeguro)
  const [editando, setEditando] = useState(false)
  return (
    <section className="tarjeta" aria-label="Seguro de accidentes">
      <h2>Seguro de accidentes</h2>
      <ConConsulta consulta={consulta}>
        {({ seguro, vencido }) =>
          editando ? (
            <FormularioDatos
              campos={campos(seguro)}
              textoGuardar="Guardar seguro"
              alCancelar={() => setEditando(false)}
              alGuardar={async (valores) => {
                await api.guardarSeguro(valores)
                setEditando(false)
                consulta.recargar()
              }}
            />
          ) : (
            <>
              {seguro ? (
                <Datos filas={[['Aseguradora', seguro.aseguradora], ['Póliza', seguro.poliza], ['Teléfono', seguro.telefono], ['Vigente hasta', formatoFecha(seguro.venceEn)]]} />
              ) : (
                <p>Agrégalo solo cuando la póliza ya esté contratada: los repartidores lo verán en su perfil.</p>
              )}
              {vencido && <p className="texto-error">Ya venció: los repartidores no lo ven.</p>}
              <Boton onClick={() => setEditando(true)}>{seguro ? 'Cambiar seguro' : 'Agregar seguro'}</Boton>
            </>
          )
        }
      </ConConsulta>
    </section>
  )
}
