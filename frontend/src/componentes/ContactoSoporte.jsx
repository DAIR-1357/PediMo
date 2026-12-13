import { CONTACTO, enlaceSoporte } from '../soporte.js'

/** WhatsApp y llamada a soporte. No muestra nada si falta configurar el teléfono. */
export default function ContactoSoporte({ className = 'tarjeta' }) {
  if (CONTACTO === null) return null
  return (
    <section className={className} aria-label="Contacto de soporte">
      <h2>¿Necesitas ayuda?</h2>
      {CONTACTO.horario && <p className="nota">{CONTACTO.horario}</p>}
      <div className="botones">
        <a className="boton boton-secundario" href={enlaceSoporte(CONTACTO.telefono)} target="_blank" rel="noreferrer">WhatsApp</a>
        <a className="boton boton-secundario" href={`tel:+52${CONTACTO.telefono}`}>Llamar</a>
      </div>
    </section>
  )
}
