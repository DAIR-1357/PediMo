import { useState } from 'react'
import { urlCatalogo } from '../imagenes.js'
import Icono from './Icono.jsx'

/** Foto del catálogo, o un icono si no hay o no cargó. Decorativa: el nombre va escrito al lado. */
export default function FotoCatalogo({ ruta, icono = 'foto', className = '' }) {
  const [fallida, setFallida] = useState(null)
  const clase = `foto-catalogo ${className}`.trim()
  if (!ruta || fallida === ruta) return <span className={`${clase} foto-catalogo-vacia`}><Icono nombre={icono} /></span>
  return <img className={clase} src={urlCatalogo(ruta)} alt="" loading="lazy" onError={() => setFallida(ruta)} />
}
