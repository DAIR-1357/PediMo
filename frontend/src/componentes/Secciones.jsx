import { useId, useState } from 'react'

const PASOS = { ArrowRight: 1, ArrowLeft: -1 }

/**
 * Secciones en horizontal. Solo se monta la activa: el mapa y las fotos no se descargan hasta abrir la suya.
 * @param secciones [[id, texto, contenido]], al menos una
 */
export default function Secciones({ etiqueta, secciones }) {
  const [elegida, setElegida] = useState(null)
  const base = useId()
  const indice = Math.max(0, secciones.findIndex(([id]) => id === elegida))
  const [activa, , contenido] = secciones[indice]

  function alTeclear(evento) {
    const paso = PASOS[evento.key]
    if (!paso) return
    evento.preventDefault()
    const siguiente = (indice + paso + secciones.length) % secciones.length
    setElegida(secciones[siguiente][0])
    evento.currentTarget.children[siguiente].focus()
  }

  return (
    <>
      <div className="secciones" role="tablist" aria-label={etiqueta} onKeyDown={alTeclear}>
        {secciones.map(([id, texto]) => (
          <button
            key={id}
            id={`${base}-${id}`}
            type="button"
            role="tab"
            aria-selected={id === activa}
            aria-controls={id === activa ? `${base}-panel` : undefined}
            tabIndex={id === activa ? 0 : -1}
            onClick={() => setElegida(id)}
          >
            {texto}
          </button>
        ))}
      </div>
      <div key={activa} id={`${base}-panel`} className="contenido" role="tabpanel" aria-labelledby={`${base}-${activa}`} tabIndex={0}>
        {contenido}
      </div>
    </>
  )
}
