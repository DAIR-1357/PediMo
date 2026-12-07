import { useState } from 'react'
import { enviarSolicitud } from '../acceso.js'
import { diaLocal } from '../cierre.js'
import { documentosDe, FOTOS_NEGOCIO, GIROS, limiteNacimiento, OTRO_GIRO, prepararSolicitud } from '../solicitud.js'
import CampoFoto from './CampoFoto.jsx'
import Mapa from './Mapa.jsx'
import { useAccion } from './useAccion.js'

function Campo({ nombre, etiqueta, ayuda, ...resto }) {
  return (
    <div className="campo">
      <label htmlFor={nombre}>{etiqueta}</label>
      <input id={nombre} name={nombre} aria-describedby={ayuda ? `${nombre}-ayuda` : undefined} {...resto} />
      {ayuda && <p id={`${nombre}-ayuda`} className="nota">{ayuda}</p>}
    </div>
  )
}

/** opciones: [[valor, texto]]. Con alCambiar, la opción elegida la lleva quien lo usa. */
function Opciones({ nombre, pregunta, opciones, valor, alCambiar }) {
  return (
    <fieldset className="opciones">
      <legend>{pregunta}</legend>
      {opciones.map(([v, texto]) => (
        <label key={v}>
          <input type="radio" name={nombre} value={v} {...(alCambiar ? { checked: valor === v, onChange: () => alCambiar(v) } : {})} />
          {texto}
        </label>
      ))}
    </fieldset>
  )
}

const SI_NO = [['si', 'Sí'], ['no', 'No']]

function CamposMotocicleta({ hoy, cambiarABicicleta }) {
  const [licencia, setLicencia] = useState(null)
  return (
    <>
      <Opciones nombre="vehiculoPropio" pregunta="¿La moto es tuya?" opciones={SI_NO} />
      <Campo nombre="placas" etiqueta="Placas" autoCapitalize="characters" autoComplete="off" />
      <Opciones nombre="tieneLicencia" pregunta="¿Tienes licencia para conducir moto?" opciones={SI_NO} valor={licencia} alCambiar={setLicencia} />
      {licencia === 'no' && (
        <div className="aviso aviso-alerta contenido" role="status">
          <p>Para repartir en moto necesitas licencia. Sin ella puedes unirte en bicicleta.</p>
          <button type="button" className="boton boton-secundario" onClick={cambiarABicicleta}>Repartir en bicicleta</button>
        </div>
      )}
      <Campo nombre="licenciaVence" etiqueta="¿Cuándo vence tu licencia?" type="date" min={hoy} />
      <Campo nombre="seguroVence" etiqueta="¿Cuándo vence el seguro de la moto?" type="date" min={hoy} />
    </>
  )
}

function CamposRepartidor({ hoy, vehiculo, setVehiculo }) {
  return (
    <>
      <Campo nombre="nombre" etiqueta="Nombre completo" ayuda="Como aparece en tu INE" autoComplete="name" />
      <Campo
        nombre="fechaNacimiento"
        etiqueta="Fecha de nacimiento"
        ayuda="Debes tener 18 años cumplidos"
        type="date"
        max={limiteNacimiento(hoy)}
        autoComplete="bday"
      />
      <Opciones
        nombre="tipoVehiculo"
        pregunta="¿En qué vas a repartir?"
        opciones={[['MOTOCICLETA', 'Motocicleta'], ['BICICLETA', 'Bicicleta']]}
        valor={vehiculo}
        alCambiar={setVehiculo}
      />
      {vehiculo === 'MOTOCICLETA' && <CamposMotocicleta hoy={hoy} cambiarABicicleta={() => setVehiculo('BICICLETA')} />}
    </>
  )
}

function CamposNegocio({ ubicacion, setUbicacion }) {
  const [giro, setGiro] = useState('')
  return (
    <>
      <Campo nombre="nombre" etiqueta="Nombre del negocio" autoComplete="organization" />
      <div className="campo">
        <label htmlFor="giro">Giro</label>
        <select id="giro" name="giro" value={giro} onChange={(e) => setGiro(e.target.value)}>
          <option value="">Elige uno</option>
          {[...GIROS, OTRO_GIRO].map((g) => <option key={g}>{g}</option>)}
        </select>
      </div>
      {giro === OTRO_GIRO && <Campo nombre="otroGiro" etiqueta="¿Qué vende?" maxLength={60} />}
      <Campo nombre="contacto" etiqueta="Persona responsable" ayuda="La misma de la INE" autoComplete="name" />
      <Campo nombre="direccion" etiqueta="Dirección del negocio" autoComplete="street-address" />
      <p className="etiqueta">Ubicación exacta en el mapa</p>
      <Mapa inicial={ubicacion} alMarcar={setUbicacion} />
    </>
  )
}

/** Solicitud pública para incorporarse. No crea la cuenta: la revisa el administrador. */
export default function Solicitud() {
  const [hoy] = useState(() => diaLocal(new Date()))
  const [tipo, setTipo] = useState('REPARTIDOR')
  const [vehiculo, setVehiculo] = useState('MOTOCICLETA')
  const [ubicacion, setUbicacion] = useState(null)
  const [fotos, setFotos] = useState({})
  const [enviada, setEnviada] = useState(false)
  const { ocupado, error, ejecutar } = useAccion()
  const esRepartidor = tipo === 'REPARTIDOR'

  function enviar(evento) {
    evento.preventDefault()
    const valores = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(async () => {
      await enviarSolicitud(prepararSolicitud(valores, { fotos, ubicacion, hoy }))
      setEnviada(true)
    })
  }

  // La INE se conserva al cambiar de repartidor a negocio, o de moto a bicicleta.
  const campoFoto = ([clave, etiqueta]) => (
    <CampoFoto
      key={clave}
      id={`foto-${clave}`}
      etiqueta={etiqueta}
      imagen={fotos[clave]}
      alCambiar={(imagen) => setFotos((f) => ({ ...f, [clave]: imagen }))}
    />
  )

  if (enviada) {
    return (
      <section className="tarjeta" role="status">
        <h2>Recibimos tu solicitud</h2>
        <p>
          El administrador revisará tus datos y documentos. Por ahora no te llegará ningún mensaje: si la aprueba, te enviará por WhatsApp
          un enlace para crear tu contraseña.
        </p>
        <a className="volver" href="#/">Volver</a>
      </section>
    )
  }
  return (
    <form className="tarjeta acceso" aria-label="Solicitud" onSubmit={enviar} noValidate>
      <h2>Quiero unirme a Pedimo</h2>
      <label htmlFor="tipo">Quiero unirme como</label>
      <select id="tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
        <option value="REPARTIDOR">Repartidor</option>
        <option value="RESTAURANTE">Restaurante u otro negocio</option>
      </select>
      {esRepartidor
        ? <CamposRepartidor key="repartidor" hoy={hoy} vehiculo={vehiculo} setVehiculo={setVehiculo} />
        : <CamposNegocio key="negocio" ubicacion={ubicacion} setUbicacion={setUbicacion} />}
      <Campo nombre="telefono" etiqueta="Teléfono con WhatsApp" ayuda="10 dígitos. Con él entrarás a la app" type="tel" autoComplete="tel-national" />

      <h2>Documentos</h2>
      <p className="nota">Que se lean completos, sin reflejos ni dedos encima. Solo los verá el administrador.</p>
      {documentosDe(tipo, vehiculo).map(campoFoto)}
      {!esRepartidor && <h2>Fotos del negocio</h2>}
      {!esRepartidor && FOTOS_NEGOCIO.map(campoFoto)}

      <label className="casilla">
        <input type="checkbox" name="aceptaAviso" value="si" />
        <span>Acepto el <a href="#/privacidad" target="_blank" rel="noreferrer">aviso de privacidad</a></span>
      </label>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Enviando…' : 'Enviar solicitud'}</button>
      {ocupado && <p className="nota" role="status">Con poca señal puede tardar hasta 2 minutos. No cierres la página.</p>}
      <a className="volver" href="#/">Ya tengo cuenta</a>
    </form>
  )
}
