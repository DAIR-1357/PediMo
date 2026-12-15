import { useState } from 'react'
import Aviso from '../../componentes/Aviso.jsx'
import Campo from '../../componentes/Campo.jsx'
import Datos from '../../componentes/Datos.jsx'
import { formatoPesos } from '../../formato.js'
import { enlacePrivacidad } from '../../plataforma.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import EstadoConsulta from '../restaurante/EstadoConsulta.jsx'
import { EliminarCliente } from '../EliminarCuenta.jsx'
import { useAccion } from '../useAccion.js'
import VerificarTelefono from '../VerificarTelefono.jsx'

function Nombre({ inicial, guardar, alCancelar }) {
  const { ocupado, error, ejecutar } = useAccion()

  function alEnviar(evento) {
    evento.preventDefault()
    const nombre = new FormData(evento.currentTarget).get('nombre').trim()
    ejecutar(async () => {
      if (nombre === '') throw new Error('Escribe tu nombre')
      await guardar(nombre)
    })
  }

  return (
    <form className="formulario" onSubmit={alEnviar} noValidate>
      <Campo id="nombre-cliente" name="nombre" etiqueta="Tu nombre" maxLength={80} autoComplete="name" defaultValue={inicial} />
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={alCancelar}>Volver</button>
        <button type="submit" className="boton" disabled={ocupado}>Guardar</button>
      </div>
    </form>
  )
}

const textoFormas = ({ conContrasena, conGoogle }) => [conGoogle && 'Google', conContrasena && 'correo y contraseña'].filter(Boolean).join(', o ')

export default function PerfilCliente({ api, salir, alEliminar }) {
  const consulta = useConsulta(api.obtenerPerfil)
  const [editando, setEditando] = useState(false)
  const [verificando, setVerificando] = useState(false)
  const p = consulta.datos

  async function guardar(nombre) {
    await api.cambiarNombre(nombre)
    setEditando(false)
    consulta.recargar()
  }

  return (
    <>
      <EstadoConsulta consulta={consulta} />
      {p?.bloqueadoPorImpago && <Aviso tipo="error">Tienes un pedido sin pagar o que no recibiste. Escríbenos a soporte para volver a pedir.</Aviso>}
      {p?.bloqueado && !p.bloqueadoPorImpago && <Aviso tipo="error">Tu cuenta está bloqueada para pedir. Escríbenos a soporte.</Aviso>}
      {p?.saldoCentavos > 0 && (
        <section className="tarjeta" aria-label="Tu saldo a favor">
          <h2>Tu saldo a favor</h2>
          <p className="monto-principal">{formatoPesos(p.saldoCentavos)}</p>
          <p className="nota">Se descuenta automáticamente en tu próximo pedido, y puedes quitarlo antes de pedir. No vence.</p>
        </section>
      )}
      {p && (
        <section className="tarjeta" aria-label="Mis datos">
          {editando ? (
            <Nombre inicial={p.nombre} guardar={guardar} alCancelar={() => setEditando(false)} />
          ) : (
            <>
              <Datos filas={[['Nombre', p.nombre], ...(p.correo ? [['Correo', p.correo]] : []), ['Entras con', textoFormas(p)], ['Teléfono', p.telefono ?? 'Sin verificar']]} />
              <button type="button" className="boton boton-secundario" onClick={() => setEditando(true)}>Cambiar nombre</button>
              {p.telefono === null && !verificando && (
                <button type="button" className="boton boton-secundario" onClick={() => setVerificando(true)}>Verificar mi teléfono</button>
              )}
            </>
          )}
        </section>
      )}
      {p?.telefono === null && verificando && (
        <VerificarTelefono
          motivo="Lo usan el negocio y el repartidor si necesitan llamarte por tu pedido."
          pedirCodigo={api.pedirCodigoTelefono}
          verificar={api.verificarTelefono}
          alTerminar={() => {
            setVerificando(false)
            consulta.recargar()
          }}
          alCancelar={() => setVerificando(false)}
        />
      )}
      <a className="boton boton-secundario" href="#/c/direcciones">Mis direcciones</a>
      <a className="boton boton-secundario" href="#/c/soporte">Ayuda y mis reportes</a>
      <a className="volver" href={enlacePrivacidad()}>Aviso de privacidad</a>
      <button type="button" className="boton boton-secundario" onClick={salir}>Cerrar sesión</button>
      {p && <EliminarCliente obtener={api.obtenerEliminacion} eliminar={api.eliminarCuenta} alTerminar={alEliminar} />}
    </>
  )
}
