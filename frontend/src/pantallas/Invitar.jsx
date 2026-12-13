import { useState } from 'react'
import { formatoPesos } from '../formato.js'
import { ubicacionWeb } from '../plataforma.js'
import { useConsulta } from '../restaurante/useConsulta.js'

const enlaceRegistro = ({ origin, pathname }) => `${origin}${pathname}#/registro`
const mensaje = (codigo) => `Reparte con Pedimo. Regístrate en ${enlaceRegistro(ubicacionWeb())} y escribe mi código ${codigo} en tu solicitud.`

/** Código para invitar a otros repartidores. No sale si Pedimo no tiene bono por invitar, o sin señal. */
export default function Invitar({ obtener }) {
  const { datos: invitacion } = useConsulta(obtener)
  const [copiado, setCopiado] = useState(false)
  if (!invitacion) return null
  const { codigo, bonoCentavos, entregas, dias, invitados, conBono } = invitacion

  async function copiar() {
    await navigator.clipboard.writeText(codigo).catch(() => {}) // se puede leer y dictar
    setCopiado(true)
  }

  return (
    <section className="tarjeta" aria-label="Invita a un repartidor">
      <h2>Invita a un repartidor</h2>
      <p>Ganas {formatoPesos(bonoCentavos)} cuando tu invitado complete {entregas} entregas en sus primeros {dias} días.</p>
      <p>Tu código: <strong>{codigo}</strong></p>
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={copiar}>{copiado ? 'Copiado' : 'Copiar código'}</button>
        <a className="boton" href={`https://wa.me/?text=${encodeURIComponent(mensaje(codigo))}`} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>
      </div>
      {invitados > 0 && <p className="nota">Se han unido con tu código: {invitados}. Bonos que ganaste: {conBono}.</p>}
    </section>
  )
}
