import { useState } from 'react'
import { diaLocal } from '../cierre.js'
import Aviso from '../componentes/Aviso.jsx'
import { enlacePrivacidad } from '../plataforma.js'
import {
  clavesDeFotos, documentosDe, FOTOS_NEGOCIO, GIROS, limiteNacimiento, OTRO_GIRO, prepararSolicitud, valoresIniciales,
} from '../solicitud.js'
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

/** opciones: [[valor, texto]]. Con alCambiar, la opción elegida la lleva quien lo usa; sin él, valor es solo la inicial. */
function Opciones({ nombre, pregunta, opciones, valor, alCambiar }) {
  return (
    <fieldset className="opciones">
      <legend>{pregunta}</legend>
      {opciones.map(([v, texto]) => (
        <label key={v}>
          <input type="radio" name={nombre} value={v} {...(alCambiar ? { checked: valor === v, onChange: () => alCambiar(v) } : { defaultChecked: valor === v })} />
          {texto}
        </label>
      ))}
    </fieldset>
  )
}

const SI_NO = [['si', 'Sí'], ['no', 'No']]

function CamposMotocicleta({ hoy, inicial, cambiarABicicleta }) {
  const [licencia, setLicencia] = useState(inicial.tieneLicencia ?? null)
  return (
    <>
      <Opciones nombre="vehiculoPropio" pregunta="¿La moto es tuya?" opciones={SI_NO} valor={inicial.vehiculoPropio} />
      <Campo nombre="placas" etiqueta="Placas" autoCapitalize="characters" autoComplete="off" defaultValue={inicial.placas} />
      <Opciones nombre="tieneLicencia" pregunta="¿Tienes licencia para conducir moto?" opciones={SI_NO} valor={licencia} alCambiar={setLicencia} />
      {licencia === 'no' && (
        <div className="aviso aviso-alerta contenido" role="status">
          <p>Para repartir en moto necesitas licencia. Sin ella puedes unirte en bicicleta.</p>
          <button type="button" className="boton boton-secundario" onClick={cambiarABicicleta}>Repartir en bicicleta</button>
        </div>
      )}
      <Campo nombre="licenciaVence" etiqueta="¿Cuándo vence tu licencia?" type="date" min={hoy} defaultValue={inicial.licenciaVence} />
      <Campo nombre="seguroVence" etiqueta="¿Cuándo vence el seguro de la moto?" type="date" min={hoy} defaultValue={inicial.seguroVence} />
    </>
  )
}

function CamposRepartidor({ hoy, inicial, vehiculo, setVehiculo }) {
  return (
    <>
      <Campo nombre="nombre" etiqueta="Nombre completo" ayuda="Como aparece en tu INE" autoComplete="name" defaultValue={inicial.nombre} />
      <Campo
        nombre="fechaNacimiento"
        etiqueta="Fecha de nacimiento"
        ayuda="Debes tener 18 años cumplidos"
        type="date"
        max={limiteNacimiento(hoy)}
        autoComplete="bday"
        defaultValue={inicial.fechaNacimiento}
      />
      <Opciones
        nombre="tipoVehiculo"
        pregunta="¿En qué vas a repartir?"
        opciones={[['MOTOCICLETA', 'Motocicleta'], ['BICICLETA', 'Bicicleta']]}
        valor={vehiculo}
        alCambiar={setVehiculo}
      />
      {vehiculo === 'MOTOCICLETA' && <CamposMotocicleta hoy={hoy} inicial={inicial} cambiarABicicleta={() => setVehiculo('BICICLETA')} />}
    </>
  )
}

function CamposNegocio({ inicial, ubicacion, setUbicacion }) {
  const [giro, setGiro] = useState(inicial.giro ?? '')
  return (
    <>
      <Campo nombre="nombre" etiqueta="Nombre del negocio" autoComplete="organization" defaultValue={inicial.nombre} />
      <div className="campo">
        <label htmlFor="giro">Giro</label>
        <select id="giro" name="giro" value={giro} onChange={(e) => setGiro(e.target.value)}>
          <option value="">Elige uno</option>
          {[...GIROS, OTRO_GIRO].map((g) => <option key={g}>{g}</option>)}
        </select>
      </div>
      {giro === OTRO_GIRO && <Campo nombre="otroGiro" etiqueta="¿Qué vende?" maxLength={60} defaultValue={inicial.otroGiro} />}
      <Campo nombre="contacto" etiqueta="Persona responsable" ayuda="La misma de la INE" autoComplete="name" defaultValue={inicial.contacto} />
      <Campo nombre="direccion" etiqueta="Dirección del negocio" autoComplete="street-address" defaultValue={inicial.direccion} />
      <p className="etiqueta">Ubicación exacta en el mapa</p>
      <Mapa inicial={ubicacion} alMarcar={setUbicacion} />
    </>
  )
}

/**
 * Datos y documentos para incorporarse. La revisa el administrador.
 * @param telefono el de la cuenta, ya verificado
 * @param pideCodigo hay bono para quien invita: se puede escribir su código
 * @param anterior la solicitud rechazada que se corrige, o null. Solo cuenta al abrir: recargarla no borra lo escrito.
 * @param enviar recibe lo que devuelve prepararSolicitud
 */
export default function Solicitud({ telefono, pideCodigo = false, anterior, enviar }) {
  const [previa] = useState(anterior)
  const [guardadas] = useState(() => clavesDeFotos(anterior?.fotos))
  const [hoy] = useState(() => diaLocal(new Date()))
  const [tipo, setTipo] = useState(previa?.tipo ?? 'REPARTIDOR')
  const [vehiculo, setVehiculo] = useState(previa?.tipoVehiculo ?? 'MOTOCICLETA')
  const [ubicacion, setUbicacion] = useState(previa?.ubicacion ?? null)
  const [fotos, setFotos] = useState({})
  const { ocupado, error, ejecutar } = useAccion()
  const esRepartidor = tipo === 'REPARTIDOR'
  const inicial = valoresIniciales(previa?.tipo === tipo ? previa : null)

  function alEnviar(evento) {
    evento.preventDefault()
    const valores = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(async () => enviar(prepararSolicitud(valores, { fotos, guardadas, ubicacion, hoy })))
  }

  // La INE se conserva al cambiar de repartidor a negocio, o de moto a bicicleta.
  const campoFoto = ([clave, etiqueta]) => (
    <CampoFoto
      key={clave}
      id={`foto-${clave}`}
      etiqueta={etiqueta}
      imagen={fotos[clave]}
      guardada={Boolean(guardadas[clave])}
      alCambiar={(imagen) => setFotos((f) => ({ ...f, [clave]: imagen }))}
    />
  )

  return (
    <form className="tarjeta acceso" aria-label="Solicitud" onSubmit={alEnviar} noValidate>
      <h2>{previa ? 'Corrige tu solicitud' : 'Completa tu solicitud'}</h2>
      {previa && <Aviso>Motivo: {previa.motivo}</Aviso>}
      <p className="nota">Entrarás con el teléfono {telefono}, ya verificado.</p>
      <label htmlFor="tipo">Quiero unirme como</label>
      <select id="tipo" name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
        <option value="REPARTIDOR">Repartidor</option>
        <option value="RESTAURANTE">Restaurante u otro negocio</option>
      </select>
      {esRepartidor
        ? <CamposRepartidor key="repartidor" hoy={hoy} inicial={inicial} vehiculo={vehiculo} setVehiculo={setVehiculo} />
        : <CamposNegocio key="negocio" inicial={inicial} ubicacion={ubicacion} setUbicacion={setUbicacion} />}
      {esRepartidor && pideCodigo && (
        <Campo nombre="codigoInvitacion" etiqueta="Código de invitación (opcional)" ayuda="Si te invitó un repartidor de Pedimo, pídele el suyo" autoCapitalize="characters" autoComplete="off" maxLength={12} defaultValue={inicial.codigoInvitacion} />
      )}

      <h2>Documentos</h2>
      <p className="nota">Que se lean completos, sin reflejos ni dedos encima. Solo los verá el administrador.</p>
      {documentosDe(tipo, vehiculo).map(campoFoto)}
      {!esRepartidor && <h2>Fotos del negocio</h2>}
      {!esRepartidor && FOTOS_NEGOCIO.map(campoFoto)}

      <label className="casilla">
        <input type="checkbox" name="aceptaAviso" value="si" />
        <span>Acepto el <a href={enlacePrivacidad()} target="_blank" rel="noreferrer">aviso de privacidad</a></span>
      </label>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Enviando…' : 'Enviar solicitud'}</button>
      {ocupado && <p className="nota" role="status">Con poca señal puede tardar hasta 2 minutos. No cierres la página.</p>}
    </form>
  )
}
