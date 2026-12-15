// Lo que cambia sin tocar el diseño. Lo que quede vacío no se muestra en la página.

export const CONFIG = {
  /** 'proximamente' o 'abierto'. Con 'abierto' y urlApp aparece "Pedir ahora". */
  estado: 'proximamente',
  /** Dirección de esta página, por ejemplo https://DOMINIO */
  urlSitio: '',
  /** Dirección de la app, por ejemplo https://app.DOMINIO. No puede ser la misma que urlSitio (ver README). */
  urlApp: '',
  /** Servidor que recibe el formulario de contacto, por ejemplo https://api.DOMINIO. Vacío: no se muestra (en desarrollo usa http://localhost:3000). */
  urlApi: '',
  /** true cuando la app ya acepta registros (necesita WhatsApp de Meta activo). */
  registroAbierto: false,
  /** 10 dígitos. Recibe por WhatsApp a quien quiere unirse mientras el registro está cerrado. */
  telefono: '',
  correo: '',
  facebook: '',
  instagram: '',
}
