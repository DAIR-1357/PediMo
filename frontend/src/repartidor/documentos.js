// Documentos que renueva quien reparte en motocicleta. Funciones puras; las reglas las valida el servidor (backend/src/revisiones.js).

export const DOCUMENTOS = {
  LICENCIA: { nombre: 'Licencia', campo: 'licenciaVence', pide: [['LICENCIA_FRENTE', 'Frente de la licencia'], ['LICENCIA_REVERSO', 'Reverso de la licencia']] },
  SEGURO: { nombre: 'Seguro', campo: 'seguroVence', pide: [['POLIZA_SEGURO', 'Póliza del seguro']] },
}

const ESTADOS = { PENDIENTE: 'En revisión', APROBADA: 'Aprobado', RECHAZADA: 'Rechazado' }
export const textoEstadoRevision = (estado) => ESTADOS[estado] ?? estado

const NOMBRES = { ROSTRO: 'Foto de perfil nueva', SELFIE: 'Selfie' }
export const nombreRevision = (tipo) => DOCUMENTOS[tipo]?.nombre ?? NOMBRES[tipo] ?? tipo

/** @param imagen JPEG en base64 */
export function prepararSelfie({ imagen, idRegistro }) {
  if (!imagen) throw new Error('Falta tu selfie')
  return { idRegistro, tipo: 'SELFIE', fotos: [{ tipo: 'SELFIE', imagen }] }
}

/** @param fotos { [tipo]: JPEG en base64 } */
export function prepararDocumento({ tipo, venceEn, fotos, idRegistro }) {
  if (!venceEn) throw new Error('Escribe cuándo vence')
  const { pide } = DOCUMENTOS[tipo]
  const falta = pide.find(([foto]) => !fotos[foto])
  if (falta) throw new Error(`Falta la foto: ${falta[1]}`)
  return { idRegistro, tipo, venceEn, fotos: pide.map(([foto]) => ({ tipo: foto, imagen: fotos[foto] })) }
}
