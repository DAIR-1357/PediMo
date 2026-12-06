/** Quién usa la app en este teléfono y cómo salir. children: avisos antes de cerrar la sesión. */
export default function Cuenta({ nombre, alSalir, children }) {
  return (
    <section className="tarjeta" aria-label="Cuenta">
      <h2>{nombre}</h2>
      {children}
      <button type="button" className="boton boton-secundario" onClick={alSalir}>Cerrar sesión</button>
    </section>
  )
}
