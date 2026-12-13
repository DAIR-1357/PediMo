import Aviso from '../../componentes/Aviso.jsx'

/** Error de una consulta, o "Cargando…" mientras no hay datos. */
export default function EstadoConsulta({ consulta: { datos, error, recargar } }) {
  if (error) {
    return (
      <>
        <Aviso tipo="error" role="alert">{error}</Aviso>
        {datos !== undefined && <p className="nota">Estos son los últimos datos recibidos.</p>}
        <button type="button" className="boton boton-secundario" onClick={recargar}>Reintentar</button>
      </>
    )
  }
  return datos === undefined ? <p className="nota">Cargando…</p> : null
}
