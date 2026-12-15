import { useCallback, useEffect, useRef, useState } from 'react'
import { eliminarSolicitante, enviarSolicitud, obtenerSolicitud, pedirCodigoTelefono, verificarTelefono } from '../acceso.js'
import Aviso from '../componentes/Aviso.jsx'
import ContactoSoporte from '../componentes/ContactoSoporte.jsx'
import Encabezado from '../componentes/Encabezado.jsx'
import { formatoFechaHora } from '../formato.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import { irA } from '../rutas.js'
import { EliminarSolicitante } from './EliminarCuenta.jsx'
import Solicitud from './Solicitud.jsx'
import VerificarTelefono from './VerificarTelefono.jsx'

const VOLVER_A_ENTRAR = 'Vuelve a entrar. Si tu solicitud ya se aprobó, verás tu cuenta.'

function EnRevision({ solicitud }) {
  return (
    <section className="tarjeta" role="status">
      <h2>Tu solicitud está en revisión</h2>
      <p>
        El administrador revisará tus datos y documentos, y te avisará el resultado por WhatsApp. También puedes verlo aquí.
      </p>
      <p className="nota">{solicitud.nombre}. Enviada el {formatoFechaHora(solicitud.enviadaEn)}</p>
    </section>
  )
}

function Rechazada({ solicitud, alCorregir }) {
  return (
    <section className="tarjeta" aria-label="Solicitud no aprobada">
      <h2>Tu solicitud no se aprobó</h2>
      <Aviso>Motivo: {solicitud.motivo}</Aviso>
      <p>Tu información sigue aquí: cambia solo lo necesario y envíala otra vez.</p>
      <button type="button" className="boton" onClick={alCorregir}>Corregir y reenviar</button>
    </section>
  )
}

/** Quien ya tiene cuenta pero todavía no es repartidor ni negocio: llena su solicitud, ve cómo va y la corrige. */
export default function AppSolicitante({ sesion: { token }, cerrar }) {
  const [corrigiendo, setCorrigiendo] = useState(false)
  const alPerderSesion = useRef(null)
  useEffect(() => {
    alPerderSesion.current = () => cerrar(VOLVER_A_ENTRAR)
  })

  /** Al aprobarse la solicitud se cierran sus sesiones: con la siguiente entra a su cuenta nueva. */
  const vigilar = useCallback((promesa) => promesa.catch((e) => {
    if (e.tipo === 'ACCESO') alPerderSesion.current()
    throw e
  }), [])
  const { datos, error, cargando, recargar } = useConsulta(useCallback(() => vigilar(obtenerSolicitud(token)), [token, vigilar]))

  async function enviar(valores) {
    await vigilar(enviarSolicitud(token, valores))
    setCorrigiendo(false)
    recargar()
  }

  const solicitud = datos?.solicitud ?? null
  const enRevision = solicitud?.estado === 'PENDIENTE'
  const llenando = datos !== undefined && !enRevision && (solicitud === null || corrigiendo)
  return (
    <div className="app">
      <Encabezado titulo="Mi solicitud">
        <button type="button" className="boton-salir" onClick={() => cerrar()}>Salir</button>
      </Encabezado>
      <main>
        {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
        {error && !datos && (
          <button type="button" className="boton boton-secundario" disabled={cargando} onClick={recargar}>Reintentar</button>
        )}
        {!datos && !error && <p className="nota">Cargando…</p>}
        {enRevision && <EnRevision solicitud={solicitud} />}
        {solicitud !== null && !enRevision && !corrigiendo && <Rechazada solicitud={solicitud} alCorregir={() => setCorrigiendo(true)} />}
        {llenando && datos.telefono === null && (
          <VerificarTelefono
            motivo="Antes de tu solicitud, comprobamos tu teléfono. Ahí te avisamos el resultado."
            pedirCodigo={(telefono) => vigilar(pedirCodigoTelefono(token, telefono))}
            verificar={(telefono, codigo) => vigilar(verificarTelefono(token, telefono, codigo))}
            alTerminar={recargar}
          />
        )}
        {llenando && datos.telefono !== null && <Solicitud telefono={datos.telefono} pideCodigo={datos.pideCodigo} anterior={solicitud} enviar={enviar} />}
        <ContactoSoporte className="tarjeta acceso" />
        {datos && <EliminarSolicitante
          formas={datos}
          eliminar={(identidad) => vigilar(eliminarSolicitante(token, identidad))}
          alTerminar={() => {
            irA('#/cuenta-eliminada')
            cerrar()
          }}
        />}
      </main>
    </div>
  )
}
