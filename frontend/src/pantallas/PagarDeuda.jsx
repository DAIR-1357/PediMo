import { useState } from 'react'
import { centavosAPesos } from '../admin/montos.js'
import Aviso from '../componentes/Aviso.jsx'
import Campo from '../componentes/Campo.jsx'
import Datos from '../componentes/Datos.jsx'
import { formatoFechaHora, formatoPesos } from '../formato.js'
import { enGrupos, METODOS, prepararDeposito, textoEstadoDeposito, textoMetodo } from '../repartidor/depositos.js'
import { nuevoIdRegistro } from '../restaurante/registro.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import CampoFoto from './CampoFoto.jsx'
import EstadoConsulta from './restaurante/EstadoConsulta.jsx'
import { useAccion } from './useAccion.js'

function Comprobante({ saldoCentavos, enviar, alTerminar }) {
  const [idRegistro] = useState(nuevoIdRegistro) // el mismo si se reintenta: no se cuenta dos veces
  const [foto, setFoto] = useState()
  const { ocupado, error, ejecutar } = useAccion()

  function guardar(evento) {
    evento.preventDefault()
    const valores = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(async () => {
      await enviar(prepararDeposito(valores, foto, idRegistro))
      alTerminar()
    })
  }

  return (
    <form className="formulario" onSubmit={guardar} noValidate>
      <Campo id="metodo" etiqueta="Cómo pagaste">
        <select id="metodo" name="metodo">
          {METODOS.map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
        </select>
      </Campo>
      <Campo id="monto" name="monto" etiqueta="Cuánto pagaste ($)" inputMode="decimal" autoComplete="off" defaultValue={saldoCentavos > 0 ? centavosAPesos(saldoCentavos) : ''} />
      <Campo id="folio" name="folio" etiqueta="Folio" ayuda="En una transferencia es la clave de rastreo. En un depósito viene en el ticket." maxLength={60} autoComplete="off" />
      <CampoFoto id="comprobante" etiqueta="Foto del comprobante" imagen={foto} alCambiar={setFoto} />
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={alTerminar}>Volver</button>
        <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Enviando…' : 'Enviar comprobante'}</button>
      </div>
    </form>
  )
}

function Ficha({ crear }) {
  const { ocupado, error, ejecutar } = useAccion()
  const abrir = () =>
    ejecutar(async () => {
      window.location.href = (await crear()).url
    })
  return (
    <>
      <h3>Pagar en tienda con ficha</h3>
      <p>Genera una ficha de Mercado Pago por todo lo que debes y págala en Oxxo u otra tienda. Vence en 3 días. Se cuenta sola, sin mandar foto.</p>
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={abrir}>{ocupado ? 'Abriendo…' : 'Generar ficha'}</button>
    </>
  )
}

function Cuenta({ datos, concepto }) {
  return (
    <>
      <h3>Transferencia o depósito</h3>
      <Datos filas={[
        ['A nombre de', datos.titular], ['Banco', datos.banco], ['CLABE, para transferir', datos.clabe],
        ['Tarjeta, para depositar', datos.tarjeta && enGrupos(datos.tarjeta)], ['Concepto', <strong key="c">{concepto}</strong>],
      ]} />
      <p className="nota">Escribe ese concepto en la transferencia. Guarda el comprobante y mándanos la foto.</p>
    </>
  )
}

/** Cómo pagar lo que debe y sus comprobantes. Sin cuenta de Pedimo ni fichas, explica que se entrega en persona. */
export default function PagarDeuda({ saldoCentavos, obtener, enviar, crearFicha }) {
  const consulta = useConsulta(obtener)
  const [abierto, setAbierto] = useState(false)
  const { datos, concepto, fichaDisponible, depositos } = consulta.datos ?? {}
  if (consulta.datos && saldoCentavos <= 0 && depositos.length === 0) return null

  function alTerminar() {
    setAbierto(false)
    consulta.recargar()
  }

  return (
    <section className="tarjeta" aria-label="Pagar a Pedimo">
      <h2>Pagar a Pedimo</h2>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos && (
        <>
          {saldoCentavos > 0 && !datos && !fichaDisponible && <p>Entrega el efectivo en persona al administrador.</p>}
          {saldoCentavos > 0 && datos && <Cuenta datos={datos} concepto={concepto} />}
          {datos && (abierto ? (
            <Comprobante saldoCentavos={saldoCentavos} enviar={enviar} alTerminar={alTerminar} />
          ) : (
            <button type="button" className="boton" onClick={() => setAbierto(true)}>Mandar comprobante</button>
          ))}
          {saldoCentavos > 0 && fichaDisponible && <Ficha crear={crearFicha} />}
          {depositos.length > 0 && (
            <>
              <h3>Tus comprobantes</h3>
              <ul className="lista">
                {depositos.map((d) => (
                  <li key={d.id} className="fila">
                    <span>
                      {formatoFechaHora(d.creadoEn)}
                      <span className="nota nota-producto">{textoMetodo(d.metodo)}, folio {d.folio}</span>
                      {d.motivoRechazo && <span className="nota nota-producto">{d.motivoRechazo}</span>}
                    </span>
                    <span>{formatoPesos(d.montoAprobadoCentavos ?? d.montoDeclaradoCentavos)}<br />{textoEstadoDeposito(d.estado)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  )
}
