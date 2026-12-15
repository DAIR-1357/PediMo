import { useCallback, useEffect, useState } from 'react'
import { catalogo } from '../../cliente/api.js'
import { guardarOrden, leerOrden, ordenarNegocios, ORDENES } from '../../cliente/orden.js'
import FotoCatalogo from '../../componentes/FotoCatalogo.jsx'
import GuiaIphone from '../../componentes/GuiaIphone.jsx'
import Icono from '../../componentes/Icono.jsx'
import Precio from '../../componentes/Precio.jsx'
import Vacio from '../../componentes/Vacio.jsx'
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
        {p.fueraDeHorario && <span className="nota">{p.fueraDeHorario.texto}</span>}
        <Precio {...p} />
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

function Negocios({ favoritos }) {
  const [categoriaId, setCategoriaId] = useState(null)
  const [orden, setOrden] = useState(() => leerOrden())
  const categorias = useConsulta(catalogo.obtenerCategorias).datos ?? []
  const consulta = useConsulta(useCallback(() => catalogo.obtenerNegocios(categoriaId), [categoriaId]))

  // Los cerrados también salen: se pueden ver y, a veces, programar.
  const guardados = categoriaId === null ? (consulta.datos ?? []).filter((n) => favoritos.includes(n.id)) : []

  function alOrdenar(e) {
    guardarOrden(e.target.value)
    setOrden(e.target.value)
  }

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
      {guardados.length > 0 && (
        <section className="contenido" aria-labelledby="titulo-favoritos">
          <h2 id="titulo-favoritos">Tus favoritos</h2>
          <div className="rejilla">{guardados.map((n) => <TarjetaNegocio key={n.id} negocio={n} />)}</div>
        </section>
      )}
      {guardados.length > 0 && <h2>Todos los negocios</h2>}
      {consulta.datos?.length > 1 && (
        <label className="orden">
          Ordenar por
          <select value={orden} onChange={alOrdenar}>
            {Object.entries(ORDENES).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
          </select>
        </label>
      )}
      <div className="rejilla">{consulta.datos && ordenarNegocios(consulta.datos, orden).map((n) => <TarjetaNegocio key={n.id} negocio={n} />)}</div>
    </>
  )
}

/** Catálogo: buscador, categorías y negocios. Público. @param favoritos ids de los que guardó; vacío sin cuenta */
export default function Inicio({ favoritos = [] }) {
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
      {buscado === '' && <GuiaIphone />}
      {buscado === '' ? <Negocios favoritos={favoritos} /> : <Resultados texto={buscado} />}
      <a className="volver enlace-trabajo" href={RUTA_ENTRAR}>Soy repartidor o negocio</a>
    </>
  )
}
