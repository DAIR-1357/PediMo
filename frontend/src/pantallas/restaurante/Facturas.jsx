import { useState } from 'react'
import Aviso from '../../componentes/Aviso.jsx'
import Campo from '../../componentes/Campo.jsx'
import Datos from '../../componentes/Datos.jsx'
import Estado from '../../componentes/Estado.jsx'
import Icono from '../../componentes/Icono.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoFechaHora, formatoPesos } from '../../formato.js'
import { formatoDia } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from '../admin/Boton.jsx'
import ConConsulta from '../admin/ConConsulta.jsx'
import { useAccion } from '../useAccion.js'
import BotonArchivo from './BotonArchivo.jsx'

const textoSemana = ({ semana, semanaFin }) => `Del ${formatoDia(semana)} al ${formatoDia(semanaFin)}`

function FormularioFiscal({ datos, regimenes, guardar, alCancelar }) {
  const { ocupado, error, ejecutar } = useAccion()

  function enviar(evento) {
    evento.preventDefault()
    const campos = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(() => guardar(campos))
  }

  return (
    <form className="formulario" onSubmit={enviar} noValidate>
      <p className="nota">Escríbelos como están en tu Constancia de Situación Fiscal.</p>
      <Campo id="rfc" name="rfc" etiqueta="RFC" autoCapitalize="characters" autoComplete="off" maxLength={20} defaultValue={datos?.rfc} />
      <Campo id="razon-social" name="razonSocial" etiqueta="Nombre o razón social" autoComplete="off" maxLength={200} defaultValue={datos?.razonSocial} />
      <Campo id="regimen" etiqueta="Régimen fiscal">
        <select id="regimen" name="regimen" defaultValue={datos?.regimen ?? ''}>
          <option value="" disabled>Elige</option>
          {regimenes.map((r) => <option key={r.clave} value={r.clave}>{r.clave} {r.nombre}</option>)}
        </select>
      </Campo>
      <Campo id="codigo-postal" name="codigoPostal" etiqueta="Código postal de tu domicilio fiscal" inputMode="numeric" autoComplete="off" maxLength={5} defaultValue={datos?.codigoPostal} />
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <div className="botones">
        {alCancelar && <button type="button" className="boton boton-secundario" onClick={alCancelar}>Volver</button>}
        <Boton tipo="submit" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar datos'}</Boton>
      </div>
    </form>
  )
}

function DatosFiscales({ datos, regimenes, guardar }) {
  const [editando, setEditando] = useState(false)

  async function guardarYCerrar(campos) {
    await guardar(campos)
    setEditando(false)
  }

  return (
    <section className="tarjeta" aria-label="Datos fiscales">
      <h2>Tus datos fiscales</h2>
      {datos === null || editando ? (
        <FormularioFiscal datos={datos} regimenes={regimenes} guardar={guardarYCerrar} alCancelar={datos && (() => setEditando(false))} />
      ) : (
        <>
          <Datos filas={[
            ['RFC', datos.rfc], ['Nombre o razón social', datos.razonSocial],
            ['Régimen fiscal', regimenes.find((r) => r.clave === datos.regimen)?.nombre], ['Código postal', datos.codigoPostal],
          ]} />
          <Boton clase="boton-secundario" onClick={() => setEditando(true)}>Cambiar datos</Boton>
          <p className="nota">Si los cambias, se usan en las facturas que pidas después.</p>
        </>
      )}
    </section>
  )
}

const textoMonto = ({ montoCentavos, ivaCentavos = 0 }) =>
  `Comisión: ${formatoPesos(montoCentavos)}${ivaCentavos > 0 ? `, más ${formatoPesos(ivaCentavos)} de IVA` : ''}`

function PorFacturar({ corte, pedir, conDatos }) {
  const { ocupado, error, ejecutar } = useAccion()
  return (
    <li className="tarjeta">
      <h3>{textoSemana(corte)}</h3>
      <p>{textoMonto(corte)}</p>
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <Boton disabled={ocupado || !conDatos} onClick={() => ejecutar(() => pedir(corte.semana))}>{ocupado ? 'Pidiendo…' : 'Pedir factura'}</Boton>
    </li>
  )
}

function Factura({ factura: f, descargar }) {
  const lista = f.estado === 'LISTA'
  return (
    <li className="tarjeta">
      <div className="fila">
        <h3>{textoSemana(f)}</h3>
        <Estado valor={lista ? 'ENTREGADO' : 'PENDIENTE'}>{lista ? 'Lista' : 'En proceso'}</Estado>
      </div>
      <p>{textoMonto(f)}</p>
      <p className="nota">Pedida el {formatoFechaHora(f.solicitadaEn)}, a nombre de {f.razonSocial}, RFC {f.rfc}</p>
      {lista && (
        <div className="botones">
          <BotonArchivo pedir={() => descargar(f.id, 'PDF')}>Descargar PDF</BotonArchivo>
          <BotonArchivo pedir={() => descargar(f.id, 'XML')}>Descargar XML</BotonArchivo>
        </div>
      )}
    </li>
  )
}

/** Facturas de la comisión de Pedimo. Solo la abre el dueño. */
export default function Facturas({ api }) {
  const consulta = useConsulta(api.obtenerFacturacion)

  const yRecargar = (accion) => async (...datos) => {
    await accion(...datos)
    consulta.recargar()
  }

  return (
    <>
      <a className="volver" href="#/restaurante/ventas"><Icono nombre="volver" />Volver a ventas</a>
      <p className="nota">Son las facturas de la comisión que pagas a Pedimo, una por cada corte. Te avisamos cuando estén listas.</p>
      <ConConsulta consulta={consulta}>
        {({ datos, regimenes, porFacturar, facturas }) => (
          <>
            <DatosFiscales datos={datos} regimenes={regimenes} guardar={yRecargar(api.guardarDatosFiscales)} />
            {porFacturar.length > 0 && (
              <section aria-labelledby="por-facturar" className="contenido">
                <h2 id="por-facturar">Cortes sin factura</h2>
                {datos === null && <p className="nota">Guarda tus datos fiscales para pedirlas.</p>}
                <ul className="lista rejilla">
                  {porFacturar.map((c) => <PorFacturar key={c.semana} corte={c} conDatos={datos !== null} pedir={yRecargar(api.pedirFactura)} />)}
                </ul>
              </section>
            )}
            {facturas.length > 0 && (
              <section aria-labelledby="mis-facturas" className="contenido">
                <h2 id="mis-facturas">Tus facturas</h2>
                <ul className="lista rejilla">
                  {facturas.map((f) => <Factura key={f.id} factura={f} descargar={api.descargarFactura} />)}
                </ul>
              </section>
            )}
            {porFacturar.length + facturas.length === 0 && <Vacio icono="cortes">Cuando tengas un corte con comisión, podrás pedir su factura aquí.</Vacio>}
          </>
        )}
      </ConConsulta>
    </>
  )
}
