import { useBloqueo } from '../bloqueo.js'

/** Botón de una acción sobre los datos en pantalla: se deshabilita mientras pueden ser viejos. */
export default function Boton({ tipo = 'button', clase = '', disabled = false, ...resto }) {
  const bloqueado = useBloqueo()
  return <button type={tipo} className={`boton ${clase}`.trim()} disabled={disabled || bloqueado} {...resto} />
}
