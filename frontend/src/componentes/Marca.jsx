// Recortes de los logos oficiales (public/brand). Van dentro del código para verse también sin señal:
// el service worker solo guarda los archivos que pide index.html.
import horizontal from '../assets/pedimo-horizontal.webp?inline'
import simbolo from '../assets/pedimo-simbolo.webp?inline'

/** Logo horizontal. Su fondo es blanco: solo va sobre blanco. */
export function LogoHorizontal() {
  return <img className="logo-horizontal" src={horizontal} width="560" height="137" alt="" />
}

/** La P con líneas. Su fondo es azul marino: solo va sobre --marino. */
export function Simbolo() {
  return <img className="simbolo" src={simbolo} width="120" height="73" alt="" />
}
