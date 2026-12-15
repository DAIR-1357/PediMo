// Formulario para incorporarse: qué fotos lleva cada quien y cómo se arma el envío. Funciones puras.
// Se revisa aquí lo mismo que en el servidor para no subir las fotos, con mala señal, y enterarse después de un dato faltante.

const INE = [['INE_FRENTE', 'INE, frente'], ['INE_REVERSO', 'INE, reverso']]
const MOTOCICLETA = [
  ['LICENCIA_FRENTE', 'Licencia, frente'],
  ['LICENCIA_REVERSO', 'Licencia, reverso'],
  ['POLIZA_SEGURO', 'Póliza del seguro de la moto'],
]
export const FOTOS_NEGOCIO = [['NEGOCIO', 'Fachada del negocio'], ['NEGOCIO_2', 'Otra foto (opcional)'], ['NEGOCIO_3', 'Una más (opcional)']]
const OPCIONALES = ['NEGOCIO_2', 'NEGOCIO_3']

/** Documentos obligatorios: [[clave, etiqueta]] */
export const documentosDe = (tipo, tipoVehiculo) => (tipo === 'REPARTIDOR' && tipoVehiculo === 'MOTOCICLETA' ? [...INE, ...MOTOCICLETA] : INE)

export const GIROS = ['Comida', 'Abarrotes', 'Panadería', 'Farmacia', 'Papelería', 'Ferretería', 'Flores y regalos']
export const OTRO_GIRO = 'Otro'

const DOCUMENTOS = Object.fromEntries([...INE, ...MOTOCICLETA])
const ETIQUETAS = { ...DOCUMENTOS, NEGOCIO: 'Foto del negocio', ROSTRO: 'Rostro', VEHICULO: 'Vehículo', REPORTE: 'Foto del problema', DEPOSITO: 'Comprobante', SELFIE: 'Selfie' }
export const etiquetaFoto = (tipo) => ETIQUETAS[tipo] ?? tipo
export const esDocumento = ({ tipo }) => Object.hasOwn(DOCUMENTOS, tipo)

const VEHICULOS = { MOTOCICLETA: 'Motocicleta', BICICLETA: 'Bicicleta' }
export const textoVehiculo = (tipo) => VEHICULOS[tipo] ?? tipo

function exigir(condicion, mensaje) {
  if (!condicion) throw new Error(mensaje)
}

/** '2026-12-06' → '2008-12-06': quien nació después todavía no cumple 18. */
export const limiteNacimiento = (hoy) => `${Number(hoy.slice(0, 4)) - 18}${hoy.slice(4)}`

function datosRepartidor(v, hoy) {
  exigir(v.fechaNacimiento, 'Falta la fecha de nacimiento')
  exigir(v.fechaNacimiento <= limiteNacimiento(hoy), 'Para ser repartidor debes tener 18 años cumplidos')
  const { fechaNacimiento, tipoVehiculo } = v
  if (tipoVehiculo !== 'MOTOCICLETA') return { fechaNacimiento, tipoVehiculo }
  exigir(v.vehiculoPropio, 'Indica si la moto es tuya')
  exigir(v.placas.trim(), 'Faltan las placas')
  exigir(v.tieneLicencia, 'Indica si tienes licencia')
  exigir(v.tieneLicencia === 'si', 'Para repartir en motocicleta necesitas licencia. Sin ella puedes unirte en bicicleta')
  exigir(v.licenciaVence, 'Falta cuándo vence la licencia')
  exigir(v.licenciaVence >= hoy, 'La licencia está vencida')
  exigir(v.seguroVence, 'Falta cuándo vence el seguro')
  exigir(v.seguroVence >= hoy, 'El seguro está vencido')
  const { placas, licenciaVence, seguroVence } = v
  return { fechaNacimiento, tipoVehiculo, vehiculoPropio: v.vehiculoPropio === 'si', tieneLicencia: true, placas, licenciaVence, seguroVence }
}

function datosNegocio(v, ubicacion) {
  const giro = v.giro === OTRO_GIRO ? v.otroGiro : v.giro
  exigir(giro?.trim(), 'Falta el giro del negocio')
  exigir(v.contacto.trim(), 'Falta la persona responsable')
  exigir(v.direccion.trim(), 'Falta la dirección')
  exigir(ubicacion, 'Marca en el mapa dónde está el negocio')
  return { giro, direccion: v.direccion, contacto: v.contacto, ubicacion }
}

/** Valores para volver a llenar el formulario con una solicitud anterior. Sin ella, vacíos. */
export function valoresIniciales(anterior) {
  if (!anterior) return {}
  const { tipo, nombre, giro, direccion, contacto, fechaNacimiento, tipoVehiculo, placas, licenciaVence, seguroVence } = anterior
  if (tipo === 'RESTAURANTE') {
    const enLista = GIROS.includes(giro)
    return { nombre, direccion, contacto, giro: enLista ? giro : OTRO_GIRO, otroGiro: enLista ? '' : giro }
  }
  const codigoInvitacion = anterior.codigoInvitacion ?? ''
  if (tipoVehiculo !== 'MOTOCICLETA') return { nombre, fechaNacimiento, codigoInvitacion }
  const vehiculoPropio = anterior.vehiculoPropio ? 'si' : 'no'
  return { nombre, fechaNacimiento, codigoInvitacion, vehiculoPropio, tieneLicencia: 'si', placas, licenciaVence, seguroVence }
}

/** [{ id, tipo }] → { [clave]: id }. Las del negocio se numeran como en el formulario. */
export function clavesDeFotos(fotos = []) {
  const claves = {}
  for (const { id, tipo } of fotos) {
    let clave = tipo
    for (let n = 2; Object.hasOwn(claves, clave); n++) clave = `${tipo}_${n}`
    claves[clave] = id
  }
  return claves
}

/**
 * @param v valores del formulario, como texto
 * @param fotos { [clave]: JPEG en base64 }. Las que no correspondan a lo elegido no se mandan.
 * @param guardadas { [clave]: id } fotos de la solicitud anterior. Se usan donde no hay una nueva.
 * @param hoy AAAA-MM-DD
 */
export function prepararSolicitud(v, { fotos, guardadas = {}, ubicacion, hoy }) {
  const esRepartidor = v.tipo === 'REPARTIDOR'
  exigir(v.nombre.trim(), 'Falta el nombre')
  const propios = esRepartidor ? datosRepartidor(v, hoy) : datosNegocio(v, ubicacion)
  const campos = [...documentosDe(v.tipo, v.tipoVehiculo), ...(esRepartidor ? [] : FOTOS_NEGOCIO)]
  for (const [clave, etiqueta] of campos) exigir(fotos[clave] || guardadas[clave] || OPCIONALES.includes(clave), `Falta la foto: ${etiqueta}`)
  exigir(v.aceptaAviso, 'Para continuar debes aceptar el aviso de privacidad')
  return {
    tipo: v.tipo, nombre: v.nombre, ...propios, aceptaAviso: true,
    ...(esRepartidor && v.codigoInvitacion?.trim() ? { codigoInvitacion: v.codigoInvitacion.trim() } : {}),
    fotos: campos.filter(([clave]) => fotos[clave]).map(([clave]) => ({ tipo: clave.replace(/_\d$/, ''), imagen: fotos[clave] })),
    fotosGuardadas: campos.filter(([clave]) => !fotos[clave] && guardadas[clave]).map(([clave]) => guardadas[clave]),
  }
}
