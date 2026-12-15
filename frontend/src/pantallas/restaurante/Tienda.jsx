import { useEffect, useState } from 'react'
import { centavosAPesos, pesosACentavos } from '../../admin/montos.js'
import Aviso from '../../componentes/Aviso.jsx'
import Campo from '../../componentes/Campo.jsx'
import Estado from '../../componentes/Estado.jsx'
import { textoApertura } from '../../restaurante/horario.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from '../admin/Boton.jsx'
import ConConsulta from '../admin/ConConsulta.jsx'
import Confirmacion from '../admin/Confirmacion.jsx'
import { useAccion } from '../useAccion.js'
import FechasEspeciales from './FechasEspeciales.jsx'
import FotoCatalogo from './FotoCatalogo.jsx'
import Horario from './Horario.jsx'

/** Qué ve el cliente en este momento. */
function textoSituacion({ recibePedidosApp, abierto, abiertoAhora, abre, pausadoHasta }) {
  if (!recibePedidosApp) return 'Tu negocio no aparece en la app.'
  if (abiertoAhora) return 'Los clientes ven tu negocio y pueden pedir.'
  if (!abierto) return 'Los clientes ven tu negocio, pero no pueden pedir hasta que lo abras.'
  if (pausadoHasta) return `Pausaste tu negocio. ${textoApertura(abre) ?? ''}`.trim()
  return `Fuera de tu horario. ${textoApertura(abre) ?? ''}`.trim()
}

const PAUSAS = [[15, '15 min'], [30, '30 min'], [60, '1 hora'], ['HOY', 'Por hoy']]

/** Deja de recibir pedidos por un rato. Se abre solo. */
function Pausar({ ocupado, cambiar }) {
  const [abierto, setAbierto] = useState(false)
  if (!abierto) return <Boton clase="boton-secundario" disabled={ocupado} onClick={() => setAbierto(true)}>Pausar por un rato</Boton>
  return (
    <fieldset className="pausas">
      <legend>¿Cuánto tiempo?</legend>
      <div className="botones">
        {PAUSAS.map(([pausa, texto]) => (
          <button key={pausa} type="button" className="boton boton-secundario" disabled={ocupado} onClick={() => cambiar({ pausa })}>{texto}</button>
        ))}
      </div>
      <p className="nota">Se abre solo al terminar. Los pedidos que ya recibiste siguen igual.</p>
      <button type="button" className="boton-texto" onClick={() => setAbierto(false)}>No pausar</button>
    </fieldset>
  )
}

function Situacion({ tienda: t, guardar, esEmpleado }) {
  const { ocupado, error, ejecutar } = useAccion()
  const cambiar = (cambios) => ejecutar(() => guardar(cambios))
  return (
    <section className="tarjeta" aria-labelledby="titulo-situacion">
      <div className="fila">
        <h2 id="titulo-situacion">Pedidos de la app</h2>
        <Estado valor={t.recibePedidosApp && t.abiertoAhora ? 'ACTIVO' : 'SUSPENDIDO'}>
          {!t.recibePedidosApp ? 'Apagado' : t.abiertoAhora ? 'Abierto' : t.abierto && t.pausadoHasta ? 'En pausa' : 'Cerrado'}
        </Estado>
      </div>
      <p>{textoSituacion(t)}</p>
      {t.cerradoSinRespuesta && <Aviso role="status">Cerramos tu negocio porque no respondiste tus últimos pedidos. Ábrelo cuando puedas atender.</Aviso>}
      {!t.tieneUbicacion && <Aviso>Falta tu ubicación en el mapa. Pídele al administrador que la marque.</Aviso>}
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      {t.recibePedidosApp && t.abierto && (t.pausadoHasta
        ? <Boton disabled={ocupado} onClick={() => cambiar({ pausa: null })}>Terminar la pausa</Boton>
        : <Pausar ocupado={ocupado} cambiar={cambiar} />)}
      {t.recibePedidosApp && (
        <Boton clase={t.abierto ? 'boton-secundario' : ''} disabled={ocupado} onClick={() => cambiar({ abierto: !t.abierto })}>{t.abierto ? 'Cerrar hasta que yo abra' : 'Abrir'}</Boton>
      )}
      {!esEmpleado && !t.recibePedidosApp && !t.reglasMenuAceptadas && t.tieneUbicacion && (
        <Confirmacion
          textoAbrir="Aparecer en la app"
          pregunta="En la app no se venden medicamentos con receta, tabaco ni nada ilegal. El alcohol, solo si Pedimo autorizó tu negocio y marcas cada producto como alcohol. Pedimo puede quitar de la app lo que no cumpla."
          textoConfirmar="Acepto y quiero aparecer"
          alConfirmar={() => guardar({ recibePedidosApp: true, aceptaReglasMenu: true })}
        />
      )}
      {!esEmpleado && (t.recibePedidosApp || t.reglasMenuAceptadas || !t.tieneUbicacion) && (
        <Boton
          clase={t.recibePedidosApp ? 'boton-secundario' : ''}
          disabled={ocupado || (!t.recibePedidosApp && !t.tieneUbicacion)}
          onClick={() => cambiar({ recibePedidosApp: !t.recibePedidosApp })}
        >
          {t.recibePedidosApp ? 'Dejar de aparecer en la app' : 'Aparecer en la app'}
        </Boton>
      )}
    </section>
  )
}

/** Solo si Pedimo ya cobra con tarjeta: en efectivo, nadie respondería por lo que no se recoja. */
function Recoger({ tienda: t, guardar }) {
  const { ocupado, error, ejecutar } = useAccion()
  return (
    <section className="tarjeta" aria-labelledby="titulo-recoger">
      <div className="fila">
        <h2 id="titulo-recoger">Recoger en el local</h2>
        <Estado valor={t.aceptaRecoger ? 'ACTIVO' : 'SUSPENDIDO'}>{t.aceptaRecoger ? 'Activado' : 'Apagado'}</Estado>
      </div>
      <p>El cliente paga con tarjeta y pasa por su pedido. Tú le avisas cuando esté listo y se lo entregas con su clave. La comisión es la misma y lo cobras en tu corte.</p>
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <Boton clase={t.aceptaRecoger ? 'boton-secundario' : ''} disabled={ocupado} onClick={() => ejecutar(() => guardar({ aceptaRecoger: !t.aceptaRecoger }))}>
        {t.aceptaRecoger ? 'Dejar de ofrecerlo' : 'Ofrecer recoger en el local'}
      </Boton>
    </section>
  )
}

function Detalles({ tienda: t, categorias, guardar }) {
  const { ocupado, error, ejecutar } = useAccion()

  function alEnviar(evento) {
    evento.preventDefault()
    const { categoria, minutos, minimo } = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(async () => {
      if (!/^\d{1,3}$/.test(minutos.trim())) throw new Error('Escribe los minutos de preparación, por ejemplo 20')
      const pedidoMinimoCentavos = pesosACentavos(minimo, 'el pedido mínimo')
      await guardar({ pedidoMinimoCentavos, categoriaId: categoria === '' ? null : Number(categoria), tiempoPreparacionMin: Number(minutos) })
    })
  }

  return (
    <form className="tarjeta" aria-label="Datos de la tienda" onSubmit={alEnviar} noValidate>
      <h2>Datos de la tienda</h2>
      <Campo id="categoria-tienda" etiqueta="Categoría">
        <select id="categoria-tienda" name="categoria" defaultValue={t.categoriaId ?? ''}>
          <option value="">Sin categoría</option>
          {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </select>
      </Campo>
      <Campo
        id="minutos-tienda" name="minutos" etiqueta="Minutos de preparación" ayuda="De 5 a 120. El cliente ve este tiempo más el traslado."
        inputMode="numeric" autoComplete="off" defaultValue={t.tiempoPreparacionMin}
      />
      <Campo
        id="minimo-tienda" name="minimo" etiqueta="Pedido mínimo ($)" ayuda="Solo productos, en la app. Con 0 no hay mínimo."
        inputMode="decimal" autoComplete="off" defaultValue={centavosAPesos(t.pedidoMinimoCentavos)}
      />
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <Boton tipo="submit" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar datos'}</Boton>
    </form>
  )
}

/** Cómo se ve el negocio en la app del cliente y cuándo recibe pedidos. Un empleado solo abre, cierra o pausa. */
export default function Tienda({ api, esEmpleado }) {
  const consulta = useConsulta(api.obtenerTienda)
  const [guardado, setGuardado] = useState(false)
  const { recargar } = consulta
  const pausadoHasta = consulta.datos?.tienda.pausadoHasta ?? null

  // Al terminar la pausa, la pantalla muestra que ya abrió.
  useEffect(() => {
    if (pausadoHasta === null) return undefined
    const aviso = setTimeout(recargar, Math.max(0, Date.parse(pausadoHasta) - Date.now()) + 1000)
    return () => clearTimeout(aviso)
  }, [pausadoHasta, recargar])

  async function aplicar(accion) {
    setGuardado(false)
    await accion()
    setGuardado(true)
    consulta.recargar()
  }
  const guardar = (cambios) => aplicar(() => api.editarTienda(cambios))

  return (
    <ConConsulta consulta={consulta}>
      {({ tienda, categorias }) => (
        <>
          <div role="status">{guardado && <Aviso tipo="exito">Cambios guardados.</Aviso>}</div>
          <Situacion key={tienda.pausadoHasta} tienda={tienda} guardar={guardar} esEmpleado={esEmpleado} />
          {!esEmpleado && (
            <>
              {tienda.puedeRecoger && tienda.recibePedidosApp && <Recoger tienda={tienda} guardar={guardar} />}
              <Detalles key={`${tienda.categoriaId}-${tienda.tiempoPreparacionMin}-${tienda.pedidoMinimoCentavos}`} tienda={tienda} categorias={categorias} guardar={guardar} />
              <Horario key={JSON.stringify(tienda.horario)} inicial={tienda.horario} guardar={(horario) => guardar({ horario })} />
              <FechasEspeciales fechas={tienda.fechasEspeciales ?? {}} guardar={(fechasEspeciales) => guardar({ fechasEspeciales })} />
              <section className="tarjeta" aria-labelledby="titulo-fotos">
                <h2 id="titulo-fotos">Fotos</h2>
                <FotoCatalogo id="portada" etiqueta="Portada" ruta={tienda.portada} guardar={(imagen) => aplicar(() => api.cambiarImagen('portada', imagen))} />
                <FotoCatalogo id="logo" etiqueta="Logo" ruta={tienda.logo} guardar={(imagen) => aplicar(() => api.cambiarImagen('logo', imagen))} />
              </section>
            </>
          )}
        </>
      )}
    </ConConsulta>
  )
}
