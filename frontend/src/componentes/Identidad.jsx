import Avatar from './Avatar.jsx'

/** Inicial, nombre y resumen de una cuenta. @param Nombre etiqueta del nombre: 'h2' donde es el título. */
export default function Identidad({ nombre, resumen, Nombre = 'p' }) {
  return (
    <div className="identidad">
      <Avatar nombre={nombre} />
      <div>
        <Nombre className="identidad-nombre">{nombre}</Nombre>
        {resumen && <p className="nota">{resumen}</p>}
      </div>
    </div>
  )
}
