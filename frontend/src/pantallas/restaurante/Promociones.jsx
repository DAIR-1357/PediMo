import { useCallback, useState } from 'react'
import { diaLocal } from '../../cierre.js'
import Aviso from '../../componentes/Aviso.jsx'
import BarraAccion from '../../componentes/BarraAccion.jsx'
import Campo from '../../componentes/Campo.jsx'
import Estado from '../../componentes/Estado.jsx'
import Icono from '../../componentes/Icono.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { prepararPromocion, textoEstadoPromocion, textoFechas, tonoPromocion } from '../../restaurante/promociones.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from '../admin/Boton.jsx'
import ConConsulta from '../admin/ConConsulta.jsx'
import Confirmacion from '../admin/Confirmacion.jsx'
import { useAccion } from '../useAccion.js'

/** @param promocion la que se edita; sin ella, es nueva */
function Formulario({ promocion: p, productos, guardar, cerrar }) {
  const { ocupado, error, ejecutar } = useAccion()
  const [alcance, setAlcance] = useState(p?.todoElMenu === false ? 'ALGUNOS' : 'TODO')
  const id = p?.id ?? 'nueva'
  const hoy = diaLocal(new Date())
  const elegidos = new Set(p?.productos.map((x) => x.id))
  // Uno desactivado sigue en la lista si ya estaba elegido, para poder quitarlo.
  const visibles = productos.filter((x) => x.activo || elegidos.has(x.id))

  function alEnviar(evento) {
    evento.preventDefault()
    const datos = new FormData(evento.currentTarget)
    ejecutar(async () => {
      await guardar(prepararPromocion(Object.fromEntries(datos), datos.getAll('producto').map(Number)))
      cerrar()
    })
  }

  return (
    <form className="formulario" onSubmit={alEnviar} noValidate autoComplete="off">
      <Campo id={`nombre-${id}`} name="nombre" etiqueta="Nombre" ayuda="Solo lo ves tú. Por ejemplo: Lunes de tacos" maxLength={60} defaultValue={p?.nombre} />
      <Campo id={`porcentaje-${id}`} name="porcentaje" etiqueta="Descuento (%)" ayuda="De 5 a 70" inputMode="numeric" maxLength={2} defaultValue={p?.porcentaje} />
      <div className="botones">
        <Campo id={`inicio-${id}`} name="inicio" etiqueta="Empieza" type="date" defaultValue={p?.inicio ?? hoy} />
        <Campo id={`fin-${id}`} name="fin" etiqueta="Termina" type="date" defaultValue={p?.fin ?? hoy} />
      </div>
      <fieldset className="opciones-lista">
        <legend>¿En qué productos?</legend>
        <label>
          <input type="radio" name="alcance" value="TODO" checked={alcance === 'TODO'} onChange={() => setAlcance('TODO')} />
          <span>Todo el menú</span>
        </label>
        <label>
          <input type="radio" name="alcance" value="ALGUNOS" checked={alcance === 'ALGUNOS'} onChange={() => setAlcance('ALGUNOS')} />
          <span>Solo algunos</span>
        </label>
      </fieldset>
      {alcance === 'ALGUNOS' && (
        <fieldset className="opciones-lista">
          <legend>Productos</legend>
          {visibles.map((x) => (
            <label key={x.id}>
              <input type="checkbox" name="producto" value={x.id} defaultChecked={elegidos.has(x.id)} />
              <span className="crece">{x.nombre}{!x.activo && ' (desactivado)'}</span>
              <span>{formatoPesos(x.precioCentavos)}</span>
            </label>
          ))}
        </fieldset>
      )}
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={cerrar}>Volver</button>
        <Boton tipo="submit" disabled={ocupado}>Guardar promoción</Boton>
      </div>
    </form>
  )
}

function Promocion({ promocion: p, productos, editar }) {
  const [editando, setEditando] = useState(false)
  if (editando) {
    return (
      <li className="tarjeta">
        <Formulario promocion={p} productos={productos} guardar={(datos) => editar(p.id, datos)} cerrar={() => setEditando(false)} />
      </li>
    )
  }
  return (
    <li className="tarjeta">
      <div className="fila">
        <strong className="crece">{p.nombre}</strong>
        <Estado valor={tonoPromocion(p.estado)}>{textoEstadoPromocion(p.estado)}</Estado>
      </div>
      <p><strong>{p.porcentaje}% de descuento</strong> en {p.todoElMenu ? 'todo el menú' : p.productos.map((x) => x.nombre).join(', ')}</p>
      <p className="nota">{textoFechas(p)}</p>
      <Boton clase="boton-secundario" onClick={() => setEditando(true)}>Editar {p.nombre}</Boton>
      {p.estado !== 'TERMINADA' && (
        <Confirmacion
          key={String(p.activa)} // se cierra cuando el cambio ya se ve
          textoAbrir={`${p.activa ? 'Pausar' : 'Activar'} ${p.nombre}`}
          pregunta={p.activa ? 'Los precios vuelven a ser los normales. Los pedidos ya hechos no cambian.' : 'El descuento vuelve a verse en la app en sus fechas.'}
          textoConfirmar={p.activa ? 'Confirmar pausa' : 'Confirmar activación'}
          alConfirmar={() => editar(p.id, { activa: !p.activa })}
        />
      )}
    </li>
  )
}

/** Descuentos que crea y paga el negocio. Solo valen en la app. */
export default function Promociones({ api }) {
  const consulta = useConsulta(useCallback(async () => {
    const [promociones, productos] = await Promise.all([api.obtenerPromociones(), api.obtenerProductos()])
    return { promociones, productos }
  }, [api]))
  const [alta, setAlta] = useState(false)

  async function editar(id, cambios) {
    await api.editarPromocion(id, cambios)
    consulta.recargar()
  }

  function abrirAlta() {
    setAlta(true)
    window.scrollTo(0, 0) // el formulario se abre arriba de la lista
  }

  return (
    <>
      <a className="volver" href="#/restaurante/menu"><Icono nombre="volver" />Volver al menú</a>
      <ConConsulta consulta={consulta}>
        {({ promociones, productos }) => (
          <>
            <Aviso role="note">
              Tú pagas el descuento. Pedimo cobra su comisión sobre el precio ya rebajado. Solo vale en la app, y si un producto tiene varias se aplica la mayor.
            </Aviso>
            {alta && (
              <section className="tarjeta" aria-labelledby="titulo-promocion">
                <h2 id="titulo-promocion">Nueva promoción</h2>
                <Formulario
                  productos={productos}
                  cerrar={() => setAlta(false)}
                  guardar={async (datos) => {
                    await api.crearPromocion(datos)
                    consulta.recargar()
                  }}
                />
              </section>
            )}
            {promociones.length === 0 && !alta && <Vacio icono="tarifas">Todavía no tienes promociones.</Vacio>}
            <ul className="lista rejilla">
              {promociones.map((p) => <Promocion key={p.id} promocion={p} productos={productos} editar={editar} />)}
            </ul>
            {!alta && (
              <BarraAccion>
                <Boton onClick={abrirAlta}>Nueva promoción</Boton>
              </BarraAccion>
            )}
          </>
        )}
      </ConConsulta>
    </>
  )
}
