import { useState } from 'react'
import Campo from '../componentes/Campo.jsx'
import { useConsulta } from '../restaurante/useConsulta.js'
import EstadoConsulta from './restaurante/EstadoConsulta.jsx'
import { useAccion } from './useAccion.js'

function Formulario({ actual, guardar, alTerminar }) {
  const { ocupado, error, ejecutar } = useAccion()

  function enviar(evento) {
    evento.preventDefault()
    const datos = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(async () => {
      await guardar(datos)
      alTerminar()
    })
  }

  return (
    <form className="formulario" onSubmit={enviar} noValidate>
      <Campo id="clabe" name="clabe" etiqueta="CLABE" ayuda="18 dígitos. La encuentras en la app de tu banco. No es el número de tu tarjeta." inputMode="numeric" autoComplete="off" />
      <Campo id="banco" name="banco" etiqueta="Banco" maxLength={60} autoComplete="off" defaultValue={actual?.banco ?? ''} />
      <Campo id="titular" name="titular" etiqueta="Nombre del titular" maxLength={100} autoComplete="off" defaultValue={actual?.titular ?? ''} />
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={alTerminar}>Volver</button>
        <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar cuenta'}</button>
      </div>
    </form>
  )
}

/** A dónde le transfiere Pedimo lo que le debe. El servidor solo devuelve los últimos 4 dígitos. */
export default function CuentaBancaria({ obtener, guardar }) {
  const consulta = useConsulta(obtener)
  const [editando, setEditando] = useState(false)
  const cuenta = consulta.datos?.cuenta

  async function alGuardar(datos) {
    await guardar(datos)
    consulta.recargar()
  }

  return (
    <section className="tarjeta" aria-label="Dónde recibes tus pagos">
      <h2>Dónde recibes tus pagos</h2>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos && (editando ? (
        <Formulario actual={cuenta} guardar={alGuardar} alTerminar={() => setEditando(false)} />
      ) : (
        <>
          {cuenta ? (
            <p>{cuenta.banco}, CLABE que termina en <strong>{cuenta.terminacion}</strong>, a nombre de {cuenta.titular}.</p>
          ) : (
            <p>Guarda tu CLABE para que Pedimo te transfiera lo que te debe. El corte es el domingo y se paga a más tardar el martes.</p>
          )}
          <button type="button" className="boton boton-secundario" onClick={() => setEditando(true)}>{cuenta ? 'Cambiar cuenta' : 'Agregar cuenta'}</button>
        </>
      ))}
    </section>
  )
}
