import { useState } from 'react'
import Aviso from '../../componentes/Aviso.jsx'
import { formatoHora } from '../../formato.js'
import Boton from './Boton.jsx'
import FormularioDatos from './FormularioDatos.jsx'

const OPCIONES = {
  ASIGNADO: [['SOLTAR', 'Buscar otro repartidor'], ['CANCELAR', 'Cancelar el pedido, sin costo para nadie']],
  RECOGIDO: [['ENTREGAR', 'Ya se entregó: el cliente lo confirmó'], ['CANCELAR', 'Cancelar el pedido']],
}

/** Un repartidor lleva el pedido y no avanza, o tuvo un problema. @param destrabar (accion, motivo) => Promise */
export default function Destrabar({ pedido: p, destrabar }) {
  const [abierto, setAbierto] = useState(false)
  const recogido = p.estado === 'RECOGIDO'
  const desde = recogido ? p.recogidoEn : p.asignadoEn

  return (
    <>
      {p.atorado && (
        <Aviso tipo="error">
          {recogido ? 'Sigue sin entregarse' : 'Sigue sin recogerse'}{desde ? ` desde las ${formatoHora(desde)}` : '.'} Llama a{' '}
          <a href={`tel:${p.repartidor.telefono}`}>{p.repartidor.nombre}</a> antes de cambiarlo: pudo avanzar sin señal.
        </Aviso>
      )}
      {abierto ? (
        <>
          {recogido && p.metodoPago === 'TARJETA' && <p className="nota">Si lo cancelas, después eliges quién absorbe los productos.</p>}
          {recogido && p.metodoPago !== 'TARJETA' && <p className="nota">Si lo cancelas, el repartidor regresa los productos al negocio y recupera lo que pagó. El cliente no queda bloqueado.</p>}
          <FormularioDatos
            campos={[
              { nombre: 'accion', etiqueta: 'Qué hacer', opciones: OPCIONES[p.estado] },
              { nombre: 'motivo', etiqueta: 'Qué pasó', ayuda: 'Queda guardado. Si lo cancelas, lo leen el cliente y el negocio' },
            ]}
            textoGuardar="Confirmar"
            alCancelar={() => setAbierto(false)}
            alGuardar={async ({ accion, motivo }) => {
              if (motivo.trim() === '') throw new Error('Escribe qué pasó')
              await destrabar(accion, motivo.trim())
            }}
          />
        </>
      ) : (
        <Boton clase={p.atorado ? undefined : 'boton-secundario'} onClick={() => setAbierto(true)}>El repartidor no puede seguir</Boton>
      )}
    </>
  )
}
