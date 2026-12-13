import { formatoHora } from '../formato.js'

/**
 * Burbujas del chat, de la más antigua a la más nueva.
 * @param propio autor que va a la derecha: 'CLIENTE' o 'REPARTIDOR'
 * @param nombreDe mensaje => quién lo escribió
 */
export default function MensajesChat({ mensajes, propio, nombreDe }) {
  return (
    <ul className="chat">
      {mensajes.map((m) => (
        <li key={m.id} className={m.autor === propio ? 'burbuja burbuja-propia' : 'burbuja'}>
          <span className="solo-lector">{nombreDe(m)}: </span>
          <p className="texto-libre">{m.texto}</p>
          <p className="burbuja-hora">{formatoHora(m.creadoEn)}{m.autor === propio && m.leido && ' · Visto'}</p>
        </li>
      ))}
    </ul>
  )
}
