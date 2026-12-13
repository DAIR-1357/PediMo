import { enlaceWhatsApp } from '../../admin/activacion.js'
import Aviso from '../../componentes/Aviso.jsx'
import { formatoFechaHora } from '../../formato.js'
import { ubicacionWeb } from '../../plataforma.js'

/**
 * Enlace recién generado, listo para enviarse desde el WhatsApp del administrador. No se muestra ni se copia:
 * mandarlo a otro lado no demostraría que el teléfono es de esa persona.
 * @param activacion { token, telefono, venceEn }
 */
export default function EnlaceWhatsApp({ nombre, activacion, alTerminar }) {
  return (
    <>
      <p>Envía a {nombre} el enlace para crear su contraseña, al WhatsApp {activacion.telefono}.</p>
      <a
        className="boton"
        href={enlaceWhatsApp({ ...activacion, nombre }, ubicacionWeb())}
        target="_blank"
        rel="noreferrer"
      >
        Enviar por WhatsApp
      </a>
      <Aviso role="status">
        Revisa que el chat sea el suyo antes de enviar. El enlace sirve una vez y vence en 48 horas
        ({formatoFechaHora(activacion.venceEn)}). Al cerrar este aviso ya no se podrá ver, pero puedes generar otro.
      </Aviso>
      <button type="button" className="boton boton-secundario" onClick={alTerminar}>Ya lo envié</button>
    </>
  )
}
