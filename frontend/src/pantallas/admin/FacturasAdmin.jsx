import { leerBase64 } from '../../admin/archivos.js'
import Aviso from '../../componentes/Aviso.jsx'
import Campo from '../../componentes/Campo.jsx'
import Datos from '../../componentes/Datos.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoFechaHora, formatoPesos } from '../../formato.js'
import { formatoDia } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { useAccion } from '../useAccion.js'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'

function SubirArchivos({ id, texto, subir }) {
  const { ocupado, error, ejecutar } = useAccion()

  function enviar(evento) {
    evento.preventDefault()
    const formulario = evento.currentTarget
    const { pdf, xml } = Object.fromEntries(new FormData(formulario))
    ejecutar(async () => {
      await subir({ pdf: await leerBase64(pdf, 'PDF'), xml: await leerBase64(xml, 'XML') })
      formulario.reset()
    })
  }

  return (
    <form className="formulario" onSubmit={enviar} noValidate>
      <Campo id={`pdf-${id}`} name="pdf" etiqueta="PDF" type="file" accept="application/pdf,.pdf" />
      <Campo id={`xml-${id}`} name="xml" etiqueta="XML" type="file" accept="application/xml,text/xml,.xml" />
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <Boton tipo="submit" disabled={ocupado}>{ocupado ? 'Subiendo…' : texto}</Boton>
    </form>
  )
}

function Factura({ factura: f, subir }) {
  const lista = f.estado === 'LISTA'
  return (
    <li className="tarjeta">
      <h3>{f.restaurante.nombre}</h3>
      <Datos filas={[
        ['Corte', `Del ${formatoDia(f.semana)} al ${formatoDia(f.semanaFin)}`], ['Comisión cobrada', formatoPesos(f.montoCentavos)],
        ['IVA cobrado', f.ivaCentavos > 0 && formatoPesos(f.ivaCentavos)],
        ['RFC', f.rfc], ['Nombre o razón social', f.razonSocial], ['Régimen fiscal', `${f.regimen} ${f.regimenNombre}`], ['Código postal', f.codigoPostal],
        ['Pedida', formatoFechaHora(f.solicitadaEn)], ['Enviada', lista && formatoFechaHora(f.listaEn)],
      ]} />
      {lista ? (
        <details>
          <summary>Reemplazar los archivos</summary>
          <SubirArchivos id={f.id} texto="Reemplazar" subir={(archivos) => subir(f.id, archivos)} />
        </details>
      ) : (
        <SubirArchivos id={f.id} texto="Enviar al negocio" subir={(archivos) => subir(f.id, archivos)} />
      )}
    </li>
  )
}

/** Facturas de la comisión que pidieron los negocios. Se hacen fuera de Pedimo y aquí se suben. */
export default function FacturasAdmin({ api }) {
  const consulta = useConsulta(api.obtenerFacturas)

  async function subir(id, archivos) {
    await api.subirFactura(id, archivos)
    consulta.recargar()
  }

  return (
    <ConConsulta consulta={consulta}>
      {({ pendientes, listas }) => (
        <>
          <p className="nota">Haz la factura en el portal del SAT o con tu contador, y sube aquí el PDF y el XML. Al negocio le llega un aviso.</p>
          {pendientes.length === 0 && <Vacio icono="cortes">No hay facturas pendientes.</Vacio>}
          <ul className="lista rejilla">{pendientes.map((f) => <Factura key={f.id} factura={f} subir={subir} />)}</ul>
          {listas.length > 0 && (
            <section aria-labelledby="facturas-listas" className="contenido">
              <h2 id="facturas-listas">Enviadas</h2>
              <ul className="lista rejilla">{listas.map((f) => <Factura key={f.id} factura={f} subir={subir} />)}</ul>
            </section>
          )}
        </>
      )}
    </ConConsulta>
  )
}
