import { useAccion } from '../pantallas/useAccion.js'

/** Corazón para guardar un negocio. @param favoritos de useFavoritos() */
export default function BotonFavorito({ negocio, favoritos }) {
  const { ocupado, error, ejecutar } = useAccion()
  const marcado = favoritos.ids.includes(negocio.id)
  return (
    <>
      <button type="button" className="boton-favorito" aria-pressed={marcado} disabled={ocupado} onClick={() => ejecutar(() => favoritos.cambiar(negocio.id, !marcado))}>
        <svg className="icono" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 20.5C5 15.5 2.5 12 2.5 8.5A4.8 4.8 0 0 1 12 6.8a4.8 4.8 0 0 1 9.5 1.7c0 3.5-2.5 7-9.5 12z" />
        </svg>
        {marcado ? 'En tus favoritos' : 'Guardar en favoritos'}
      </button>
      {error && <p className="texto-error" role="alert">{error}</p>}
    </>
  )
}
