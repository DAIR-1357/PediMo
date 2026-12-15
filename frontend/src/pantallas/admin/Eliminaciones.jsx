import Aviso from '../../componentes/Aviso.jsx'
import Datos from '../../componentes/Datos.jsx'
import { formatoFechaHora } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import ConConsulta from './ConConsulta.jsx'
import Confirmacion from './Confirmacion.jsx'

const TIPO = { repartidores: 'Repartidor', restaurantes: 'Negocio' }

/** Repartidores y negocios que pidieron eliminar su cuenta. Sin ninguno no muestra nada. */
export default function Eliminaciones({ api, recurso }) {
  const consulta = useConsulta(api.obtenerEliminaciones)
  return (
    <ConConsulta consulta={consulta}>
      {(todas) => {
        const cuentas = todas.filter((c) => c.recurso === recurso)
        return cuentas.length > 0 && (
          <section className="contenido" aria-labelledby="por-eliminar">
            <h2 id="por-eliminar">Pidieron eliminar su cuenta</h2>
            <ul className="lista rejilla">
              {cuentas.map((c) => (
                <li key={c.id} className="tarjeta">
                  <h3><a href={`#/admin/${c.recurso}/${c.id}`}>{c.nombre}</a></h3>
                  <Datos filas={[['Cuenta', TIPO[c.recurso]], ['Contacto', c.contacto], ['La pidió', formatoFechaHora(c.solicitadaEn)]]} />
                  {c.avisos.map((a) => <Aviso key={a}>{a}</Aviso>)}
                  {c.pendientes.length > 0 ? (
                    <>
                      <p><strong>Antes de cerrarla:</strong></p>
                      <ul>{c.pendientes.map((p) => <li key={p}>{p}</li>)}</ul>
                    </>
                  ) : (
                    <Confirmacion
                      textoAbrir="Eliminar la cuenta"
                      pregunta="Se borran sus datos personales, documentos y fotos, y ya no podrá entrar. Se conservan pedidos y cortes. No se puede deshacer."
                      textoConfirmar="Eliminar para siempre"
                      alConfirmar={async () => {
                        await api.cerrarCuenta(c.recurso, c.id)
                        consulta.recargar()
                      }}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        )
      }}
    </ConConsulta>
  )
}
