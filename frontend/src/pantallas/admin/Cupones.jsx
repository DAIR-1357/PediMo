import { useState } from 'react'
import { prepararCupon, prepararLimites, textoDescuento, textoEstadoCupon, tonoCupon } from '../../admin/cupones.js'
import { centavosAPesos } from '../../admin/montos.js'
import { diaLocal } from '../../cierre.js'
import Aviso from '../../componentes/Aviso.jsx'
import BarraAccion from '../../componentes/BarraAccion.jsx'
import Campo from '../../componentes/Campo.jsx'
import Estado from '../../componentes/Estado.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { textoFechas } from '../../restaurante/promociones.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { useAccion } from '../useAccion.js'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'
import Confirmacion from './Confirmacion.jsx'

/** @param cupon el que se edita: solo sus límites. Sin él, es nuevo. */
function Formulario({ cupon: c, guardar, cerrar }) {
  const { ocupado, error, ejecutar } = useAccion()
  const [tipo, setTipo] = useState('MONTO')
  const id = c?.id ?? 'nuevo'
  const hoy = diaLocal(new Date())

  function alEnviar(evento) {
    evento.preventDefault()
    const valores = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(async () => {
      await guardar(c ? prepararLimites(valores) : prepararCupon(valores))
      cerrar()
    })
  }

  return (
    <form className="formulario" onSubmit={alEnviar} noValidate autoComplete="off">
      {c ? <p><strong>{c.codigo}</strong>: {textoDescuento(c)}</p> : (
        <>
          <Campo id={`codigo-${id}`} name="codigo" etiqueta="Código" ayuda="De 4 a 20 letras y números. Por ejemplo: BIENVENIDO" maxLength={20} autoCapitalize="characters" spellCheck={false} />
          <fieldset className="opciones-lista">
            <legend>¿Qué descuenta?</legend>
            <label>
              <input type="radio" name="tipo" value="MONTO" checked={tipo === 'MONTO'} onChange={() => setTipo('MONTO')} />
              <span>Una cantidad</span>
            </label>
            <label>
              <input type="radio" name="tipo" value="ENVIO_GRATIS" checked={tipo === 'ENVIO_GRATIS'} onChange={() => setTipo('ENVIO_GRATIS')} />
              <span>El envío</span>
            </label>
          </fieldset>
          {tipo === 'MONTO' && <Campo id={`monto-${id}`} name="monto" etiqueta="Descuento ($)" ayuda="De hasta 500. Cubre productos y envío" inputMode="decimal" />}
        </>
      )}
      <div className="botones">
        {!c && <Campo id={`inicio-${id}`} name="inicio" etiqueta="Empieza" type="date" defaultValue={hoy} />}
        <Campo id={`fin-${id}`} name="fin" etiqueta="Termina" type="date" defaultValue={c?.fin ?? hoy} />
      </div>
      <Campo id={`minimo-${id}`} name="minimo" etiqueta="Mínimo en productos ($)" ayuda="Con 0 vale en cualquier pedido" inputMode="decimal" defaultValue={centavosAPesos(c?.minimoCentavos ?? 0)} />
      <div className="botones">
        <Campo id={`usos-${id}`} name="usosTotales" etiqueta="Usos en total" inputMode="numeric" maxLength={5} defaultValue={c?.usosTotales} />
        <Campo id={`por-cliente-${id}`} name="usosPorCliente" etiqueta="Usos por cliente" inputMode="numeric" maxLength={3} defaultValue={c?.usosPorCliente ?? 1} />
      </div>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={cerrar}>Volver</button>
        <Boton tipo="submit" disabled={ocupado}>Guardar cupón</Boton>
      </div>
    </form>
  )
}

function Cupon({ cupon: c, editar }) {
  const [editando, setEditando] = useState(false)
  if (editando) {
    return (
      <li className="tarjeta">
        <Formulario cupon={c} guardar={(datos) => editar(c.id, datos)} cerrar={() => setEditando(false)} />
      </li>
    )
  }
  return (
    <li className="tarjeta">
      <div className="fila">
        <strong className="crece">{c.codigo}</strong>
        <Estado valor={tonoCupon(c.estado)}>{textoEstadoCupon(c.estado)}</Estado>
      </div>
      <p>
        <strong>{textoDescuento(c)}</strong>
        {c.minimoCentavos > 0 && ` desde ${formatoPesos(c.minimoCentavos)} en productos`}
      </p>
      <p className="nota">{textoFechas(c)}. {c.usosPorCliente === 1 ? 'Una vez por cliente' : `Hasta ${c.usosPorCliente} veces por cliente`}.</p>
      <dl className="montos">
        <dt>Usos</dt>
        <dd>{c.usados} de {c.usosTotales}</dd>
        <dt>Descontado hasta hoy</dt>
        <dd>{formatoPesos(c.gastadoCentavos)}</dd>
        <dt>Lo más que puede costar</dt>
        <dd>{formatoPesos(c.costoMaximoCentavos)}</dd>
      </dl>
      <Boton clase="boton-secundario" onClick={() => setEditando(true)}>Editar {c.codigo}</Boton>
      {c.estado !== 'TERMINADO' && (
        <Confirmacion
          key={String(c.activo)} // se cierra cuando el cambio ya se ve
          textoAbrir={`${c.activo ? 'Pausar' : 'Activar'} ${c.codigo}`}
          pregunta={c.activo ? 'Nadie podrá usarlo mientras esté en pausa. Los pedidos ya hechos no cambian.' : 'Se podrá usar otra vez en sus fechas.'}
          textoConfirmar={c.activo ? 'Confirmar pausa' : 'Confirmar activación'}
          alConfirmar={() => editar(c.id, { activo: !c.activo })}
        />
      )}
    </li>
  )
}

/** Descuentos que crea y paga Pedimo. Solo valen en la app. */
export default function Cupones({ api }) {
  const consulta = useConsulta(api.obtenerCupones)
  const [alta, setAlta] = useState(false)

  async function editar(id, cambios) {
    await api.editarCupon(id, cambios)
    consulta.recargar()
  }

  function abrirAlta() {
    setAlta(true)
    window.scrollTo(0, 0) // el formulario se abre arriba de la lista
  }

  return (
    <ConConsulta consulta={consulta}>
      {(cupones) => (
        <>
          <Aviso role="note">
            Pedimo paga el descuento: el negocio y el repartidor cobran completo. Si el pedido es en efectivo, se le abona al repartidor en su cuenta.
          </Aviso>
          {alta && (
            <section className="tarjeta" aria-labelledby="titulo-cupon-nuevo">
              <h2 id="titulo-cupon-nuevo">Nuevo cupón</h2>
              <Formulario
                cerrar={() => setAlta(false)}
                guardar={async (datos) => {
                  await api.crearCupon(datos)
                  consulta.recargar()
                }}
              />
            </section>
          )}
          {cupones.length === 0 && !alta && <Vacio icono="cupones">Todavía no hay cupones.</Vacio>}
          <ul className="lista rejilla">
            {cupones.map((c) => <Cupon key={c.id} cupon={c} editar={editar} />)}
          </ul>
          {!alta && (
            <BarraAccion>
              <Boton onClick={abrirAlta}>Nuevo cupón</Boton>
            </BarraAccion>
          )}
        </>
      )}
    </ConConsulta>
  )
}
