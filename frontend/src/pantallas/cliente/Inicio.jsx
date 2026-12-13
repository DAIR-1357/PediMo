import { useCallback, useEffect, useState } from 'react'
import { catalogo } from '../../cliente/api.js'
import FotoCatalogo from '../../componentes/FotoCatalogo.jsx'
import Icono from '../../componentes/Icono.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { RUTA_ENTRAR } from '../../rutas.js'
import EstadoConsulta from '../restaurante/EstadoConsulta.jsx'
import TarjetaNegocio from './TarjetaNegocio.jsx'

const ESPERA_BUSCAR_MS = 350 // a que deje de escribir
const MAX_BUSQUEDA = 60

function ProductoEncontrado({ producto: p }) {
  return (
    <a className="tarjeta tarjeta-enlace producto" href={`#/c/negocio/${p.negocio.id}`}>
      <span className="producto-datos">
        <strong>{p.nombre}</strong>
        <span className="nota">{p.negocio.nombre}{!p.negocio.abierto && ' · Cerrado'}</span>
        <span>{formatoPesos(p.precioCentavos)}</span>
      </span>
      {p.imagen && <FotoCatalogo ruta={p.imagen} className="miniatura" />}
    </a>
  )
}

function Resultados({ texto }) {
  const consulta = useConsulta(useCallback(() => catalogo.buscar(texto), [texto]))
  const { negocios = [], productos = [] } = consulta.datos ?? {}
  return (
    <>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos && negocios.length + productos.length === 0 && (
        <Vacio icono="buscar">No encontramos “{texto}”. Prueba con otra palabra.</Vacio>
      )}
      {negocios.length > 0 && (
        <section className="contenido" aria-labelledby="titulo-negocios">
          <h2 id="titulo-negocios">Negocios</h2>
          <div className="rejilla">{negocios.map((n) => <TarjetaNegocio key={n.id} negocio={n} />)}</div>
        </section>
      )}
      {productos.length > 0 && (
        <section className="contenido" aria-labelledby="titulo-productos">
          <h2 id="titulo-productos">Productos</h2>
          <div className="rejilla">{productos.map((p) => <ProductoEncontrado key={p.id} producto={p} />)}</div>
        </section>
      )}
    </>
  )
}

function Negocios() {
  const [categoriaId, setCategoriaId] = useState(null)
  const categorias = useConsulta(catalogo.obtenerCategorias).datos ?? []
  const consulta = useConsulta(useCallback(() => catalogo.obtenerNegocios(categoriaId), [categoriaId]))
  return (
    <>
      {categorias.length > 1 && (
        <div className="categorias" role="group" aria-label="Categorías">
          {[{ id: null, nombre: 'Todo', icono: 'inicio' }, ...categorias].map((c) => (
            <button key={c.id} type="button" aria-pressed={c.id === categoriaId} onClick={() => setCategoriaId(c.id)}>
              <Icono nombre={c.icono} />
              {c.nombre}
            </button>
          ))}
        </div>
      )}
      <EstadoConsulta consulta={consulta} />
      {consulta.datos?.length === 0 && <Vacio icono="tienda">Todavía no hay negocios aquí. Vuelve pronto.</Vacio>}
      <div className="rejilla">{consulta.datos?.map((n) => <TarjetaNegocio key={n.id} negocio={n} />)}</div>
    </>
  )
}

/** Catálogo: buscador, categorías y negocios. Público. */
export default function Inicio() {
  const [texto, setTexto] = useState('')
  const [buscado, setBuscado] = useState('')

  useEffect(() => {
    const espera = setTimeout(() => setBuscado(texto.trim()), ESPERA_BUSCAR_MS)
    return () => clearTimeout(espera)
  }, [texto])

  return (
    <>
      <input
        type="search"
        aria-label="Buscar negocios o productos"
        placeholder="¿Qué se te antoja?"
        maxLength={MAX_BUSQUEDA}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
      />
      {buscado === '' ? <Negocios /> : <Resultados texto={buscado} />}
      <a className="volver enlace-trabajo" href={RUTA_ENTRAR}>Soy repartidor o negocio</a>
    </>
  )
}
