// Prepara lo escrito en los formularios del administrador. Funciones puras; las reglas de negocio las valida el servidor.

import { formatoFechaHora, formatoPesos } from '../formato.js'
import { centavosAPesos, dosDecimales, pesosACentavos } from './montos.js'

const SI_NO = [['SI', 'Sí'], ['NO', 'No']]

const ESTADOS_ALTA = { ACTIVO: 'Activo', SUSPENDIDO: 'Suspendido', BAJA: 'De baja' }
export const textoEstadoAlta = (estado) => ESTADOS_ALTA[estado] ?? estado

function obligatorio(texto, mensaje) {
  const limpio = texto.trim()
  if (limpio === '') throw new Error(mensaje)
  return limpio
}

/** Sin comisión no se manda el campo: en el alta, el servidor usa la general. */
export function prepararRestaurante(v) {
  return {
    nombre: obligatorio(v.nombre, 'Escribe el nombre'),
    direccion: obligatorio(v.direccion, 'Escribe la dirección'),
    contacto: obligatorio(v.contacto, 'Escribe el contacto'),
    ...(v.giro?.trim() ? { giro: v.giro.trim() } : {}),
    ...(v.comisionPorcentaje.trim() === ''
      ? {}
      : { comisionPorcentaje: dosDecimales(v.comisionPorcentaje, 'Escribe la comisión como porcentaje, por ejemplo 10') }),
    ...(v.preciosConIva === undefined ? {} : { preciosConIva: v.preciosConIva === 'SI', alcoholAutorizado: v.alcoholAutorizado === 'SI' }), // solo están al editar
  }
}

/** INE y capital vacíos no se mandan: al editar no cambian, y en el alta el servidor pone el capital por defecto. */
export function prepararRepartidor(v) {
  return {
    nombre: obligatorio(v.nombre, 'Escribe el nombre'),
    telefono: obligatorio(v.telefono, 'Escribe el teléfono'),
    ...(v.ine.trim() === '' ? {} : { ine: v.ine.trim() }),
    ...(v.capital.trim() === '' ? {} : { capitalMaximoCentavos: pesosACentavos(v.capital, 'el capital máximo') }),
    // Solo está al editar. Vacío se manda como null: vuelve al límite general.
    ...(v.deuda === undefined ? {} : { topeDeudaCentavos: v.deuda.trim() === '' ? null : pesosACentavos(v.deuda, 'el límite de deuda') }),
    // Solo están en el formulario de quien reparte en motocicleta.
    ...(v.placas === undefined
      ? {}
      : {
          placas: obligatorio(v.placas, 'Escribe las placas'),
          licenciaVence: obligatorio(v.licenciaVence, 'Escribe cuándo vence la licencia'),
          seguroVence: obligatorio(v.seguroVence, 'Escribe cuándo vence el seguro'),
        }),
  }
}

/** Vacío: sin límite. */
function prepararExistencias(texto) {
  const limpio = texto.trim()
  if (limpio !== '' && !/^\d{1,4}$/.test(limpio)) throw new Error('Escribe cuántos quedan, de 0 a 9999, o déjalo vacío')
  return limpio === '' ? null : Number(limpio)
}

export function prepararProducto(v) {
  return {
    nombre: obligatorio(v.nombre, 'Escribe el nombre del producto'),
    precioCentavos: pesosACentavos(v.precio, 'el precio'),
    // Vacíos se mandan como null: así se borran.
    ...(v.descripcion === undefined ? {} : { descripcion: v.descripcion.trim() || null }),
    ...(v.seccion === undefined ? {} : { seccion: v.seccion.trim() || null }),
    ...(v.esAlcohol === undefined ? {} : { esAlcohol: v.esAlcohol === 'SI' }),
    ...(v.existencias === undefined ? {} : { existencias: prepararExistencias(v.existencias) }),
  }
}

/** @param filas [{ km, pesos }] como se escribieron */
export function prepararTramos(filas) {
  return filas.map(({ km, pesos }, i) => ({
    hastaKm: dosDecimales(km, `Tramo ${i + 1}: escribe la distancia en km, por ejemplo 2.5`),
    tarifaClienteCentavos: pesosACentavos(pesos, `la tarifa del tramo ${i + 1}`),
  }))
}

function entero(texto, mensaje) {
  const limpio = texto.trim()
  if (!/^\d{1,3}$/.test(limpio)) throw new Error(mensaje)
  return Number(limpio)
}

export function prepararParametros(v) {
  return {
    topeEfectivoNuevoCentavos: pesosACentavos(v.tope, 'el tope en efectivo'),
    pedidosParaConfianza: entero(v.pedidos, 'Escribe cuántos pedidos, por ejemplo 2'),
    cuotaServicioCentavos: pesosACentavos(v.cuota, 'la cuota de servicio'),
    cargoPrioridadCentavos: pesosACentavos(v.prioridad, 'la entrega prioritaria'),
    cargoCancelacionPorcentaje: entero(v.cancelar, 'Escribe el porcentaje por cancelar, por ejemplo 50'),
    minutosRespuestaNegocio: entero(v.minutos, 'Escribe los minutos, por ejemplo 10'),
    minutosSinRepartidor: entero(v.repartidor, 'Escribe los minutos para encontrar repartidor, por ejemplo 20'),
    compensacionPorcentaje: entero(v.compensacion, 'Escribe el porcentaje que se le cubre al negocio, por ejemplo 35'),
    minutosEsperaCliente: entero(v.espera, 'Escribe los minutos para esperar al cliente, por ejemplo 10'),
    minutosSinRecoger: entero(v.sinRecoger, 'Escribe los minutos para recoger un pedido, por ejemplo 30'),
    minutosSinEntregar: entero(v.sinEntregar, 'Escribe los minutos para entregar un pedido, por ejemplo 60'),
    diasSelfie: entero(v.selfie, 'Escribe los días entre selfies, por ejemplo 7'),
    ventaAlcohol: v.alcohol === 'SI',
    topeDeudaRepartidorCentavos: pesosACentavos(v.deuda, 'el límite de deuda'),
    metaEntregas: entero(v.metaEntregas, 'Escribe las entregas de la meta, por ejemplo 30'),
    bonoMetaCentavos: pesosACentavos(v.metaBono, 'el bono de la meta'),
    referidoEntregas: entero(v.referidoEntregas, 'Escribe las entregas del invitado, por ejemplo 20'),
    referidoDias: entero(v.referidoDias, 'Escribe los días del invitado, por ejemplo 30'),
    bonoReferidoCentavos: pesosACentavos(v.referidoBono, 'el bono por invitar'),
  }
}

export const camposParametros = (p) => [
  {
    nombre: 'cuota', etiqueta: 'Cuota de servicio ($)', inicial: centavosAPesos(p.cuotaServicioCentavos), modo: 'decimal',
    ayuda: 'De 0 a 50. La paga el cliente en cada pedido, en efectivo o con tarjeta',
  },
  {
    nombre: 'prioridad', etiqueta: 'Entrega prioritaria ($)', inicial: centavosAPesos(p.cargoPrioridadCentavos), modo: 'decimal',
    ayuda: 'De 0 a 50. Es completa para el repartidor. Con 0 no se ofrece',
  },
  {
    nombre: 'cancelar', etiqueta: 'Cargo por cancelar un pedido aceptado (% de los productos)', inicial: String(p.cargoCancelacionPorcentaje), modo: 'numeric',
    ayuda: 'De 0 a 100. Solo con tarjeta. Además paga la cuota de servicio y, si un repartidor ya lo tomó, el envío',
  },
  {
    nombre: 'tope', etiqueta: 'Tope en efectivo para clientes nuevos ($)', inicial: centavosAPesos(p.topeEfectivoNuevoCentavos), modo: 'decimal',
    ayuda: 'Solo productos, sin envío. Con tarjeta no hay tope',
  },
  {
    nombre: 'pedidos', etiqueta: 'Pedidos recibidos para dejar de ser nuevo', inicial: String(p.pedidosParaConfianza), modo: 'numeric',
    ayuda: 'Con 0 no hay tope para nadie',
  },
  {
    nombre: 'minutos', etiqueta: 'Minutos del negocio para aceptar', inicial: String(p.minutosRespuestaNegocio), modo: 'numeric',
    ayuda: 'De 3 a 60. Si no responde, el pedido se rechaza solo. Con 2 seguidos se cierra su tienda en la app',
  },
  {
    nombre: 'repartidor', etiqueta: 'Minutos para encontrar repartidor', inicial: String(p.minutosSinRepartidor), modo: 'numeric',
    ayuda: 'De 10 a 60, desde que el negocio acepta. Si nadie lo toma, el pedido se cancela solo y no se cobra',
  },
  {
    nombre: 'compensacion', etiqueta: 'Lo que Pedimo le cubre al negocio si nadie lo toma (% de los productos)', inicial: String(p.compensacionPorcentaje), modo: 'numeric',
    ayuda: 'De 0 a 100. Se le abona en su corte, sin comisión. Con 0 no se cubre nada',
  },
  {
    nombre: 'espera', etiqueta: 'Minutos para esperar a un cliente que no sale', inicial: String(p.minutosEsperaCliente), modo: 'numeric',
    ayuda: 'De 5 a 30, desde que el repartidor avisa. Después puede cancelar. En efectivo, el cliente queda bloqueado',
  },
  {
    nombre: 'sinRecoger', etiqueta: 'Minutos para avisar que no se ha recogido', inicial: String(p.minutosSinRecoger), modo: 'numeric',
    ayuda: 'De 10 a 180, desde que debía estar listo. Aparece en Pedidos para que llames al repartidor',
  },
  {
    nombre: 'sinEntregar', etiqueta: 'Minutos para avisar que no se ha entregado', inicial: String(p.minutosSinEntregar), modo: 'numeric',
    ayuda: 'De 20 a 240, desde que lo recogió',
  },
  {
    nombre: 'selfie', etiqueta: 'Días entre selfies del repartidor', inicial: String(p.diasSelfie), modo: 'numeric',
    ayuda: 'De 0 a 90. Se le pide al activarse y tú la comparas con su foto. Con 0 no se pide',
  },
  {
    nombre: 'alcohol', etiqueta: '¿Vender alcohol en la app?', inicial: p.ventaAlcohol ? 'SI' : 'NO', opciones: SI_NO,
    ayuda: 'Solo en los negocios que autorices. Antes, que lo revise tu abogado y que todos tengan la app actualizada',
  },
  {
    nombre: 'deuda', etiqueta: 'Límite de deuda del repartidor ($)', inicial: centavosAPesos(p.topeDeudaRepartidorCentavos), modo: 'decimal',
    ayuda: 'Al deberlo, solo toma pedidos con tarjeta hasta que pague. Con 0 no hay límite',
  },
  {
    nombre: 'metaBono', etiqueta: 'Bono de la meta semanal ($)', inicial: centavosAPesos(p.bonoMetaCentavos), modo: 'decimal',
    ayuda: 'De 0 a 2,000. Lo paga Pedimo. Con 0 está apagada. Los cambios a la meta aplican desde el siguiente lunes',
  },
  {
    nombre: 'metaEntregas', etiqueta: 'Entregas para la meta semanal', inicial: String(p.metaEntregas), modo: 'numeric',
    ayuda: 'De 1 a 200, de lunes a domingo',
  },
  {
    nombre: 'referidoBono', etiqueta: 'Bono por invitar a un repartidor ($)', inicial: centavosAPesos(p.bonoReferidoCentavos), modo: 'decimal',
    ayuda: 'De 0 a 2,000. Solo lo gana quien invita. Con 0 está apagado. Aplica a quien se dé de alta después del cambio',
  },
  {
    nombre: 'referidoEntregas', etiqueta: 'Entregas que debe completar el invitado', inicial: String(p.referidoEntregas), modo: 'numeric',
    ayuda: 'De 1 a 200',
  },
  {
    nombre: 'referidoDias', etiqueta: 'Días que tiene el invitado', inicial: String(p.referidoDias), modo: 'numeric',
    ayuda: 'De 7 a 90, desde su alta',
  },
]

/** Solo lo que cambió, para no registrar ediciones vacías. */
export function soloCambios(actual, nuevo) {
  const cambios = Object.fromEntries(Object.entries(nuevo).filter(([campo, valor]) => actual[campo] !== valor))
  if (Object.keys(cambios).length === 0) throw new Error('No cambiaste ningún dato')
  return cambios
}

// --- Impuestos del corte ---

const PORCENTAJES = [
  ['ivaPorcentaje', 'IVA (%)', 'Se usa en la comisión y para quitar el IVA de las ventas'],
  ['retencionIsrConRfc', 'Retención de ISR, con RFC (%)', 'A negocios que guardaron su RFC de persona física'],
  ['retencionIvaConRfc', 'Retención de IVA, con RFC (%)'],
  ['retencionIsrSinRfc', 'Retención de ISR, sin RFC (%)', 'A negocios que no han guardado sus datos fiscales'],
  ['retencionIvaSinRfc', 'Retención de IVA, sin RFC (%)', 'Las retenciones son sobre ventas con tarjeta. Con 0 no se retiene'],
]

export const camposImpuestos = (p) => [
  {
    nombre: 'cobrarIvaComision', etiqueta: '¿Sumar el IVA a la comisión del negocio?', inicial: p.cobrarIvaComision ? 'SI' : 'NO', opciones: SI_NO,
    ayuda: 'Avisa antes a los negocios: con 16%, por cada $300 de venta pagan $34.80 en lugar de $30',
  },
  ...PORCENTAJES.map(([nombre, etiqueta, ayuda]) => ({ nombre, etiqueta, inicial: p[nombre], modo: 'decimal', ayuda })),
]

export const prepararImpuestos = (v) => ({
  cobrarIvaComision: v.cobrarIvaComision === 'SI',
  ...Object.fromEntries(PORCENTAJES.map(([nombre, etiqueta]) => [nombre, dosDecimales(v[nombre], `${etiqueta}: escribe un porcentaje, por ejemplo 16`)])),
})

/** Lo que se retiene a quien tiene o no tiene RFC. @param quien 'ConRfc' o 'SinRfc' */
export function textoRetencion(p, quien) {
  const [isr, iva] = [p[`retencionIsr${quien}`], p[`retencionIva${quien}`]]
  return isr === '0.00' && iva === '0.00' ? 'Nada' : `ISR ${isr}% e IVA ${iva}%`
}

// --- Reembolso al resolver un reporte ---

export const RESPONSABLES = [['NEGOCIO', 'El negocio, en su corte'], ['REPARTIDOR', 'El repartidor, en su cuenta'], ['PEDIMO', 'Pedimo']]

/**
 * @param maximos { NEGOCIO, REPARTIDOR, PEDIMO } en centavos, del servidor
 * @returns { montoCentavos, responsable }, o null si no se devuelve dinero
 */
export function prepararReembolso({ monto, responsable }, maximos) {
  if (monto.trim() === '') return null
  const montoCentavos = pesosACentavos(monto, 'cuánto se le devuelve')
  if (montoCentavos === 0) throw new Error('Para no devolver dinero, deja vacío el monto')
  if (!responsable) throw new Error('Elige quién paga el reembolso')
  if (montoCentavos > maximos[responsable]) throw new Error(`Lo más que se puede devolver es ${formatoPesos(maximos[responsable])}`)
  return { montoCentavos, responsable }
}

const EFECTO = { NEGOCIO: 'Se le cobran al negocio en su corte', REPARTIDOR: 'Se le descuentan al repartidor de su cuenta', PEDIMO: 'Los paga Pedimo' }
export const textoConfirmarReembolso = ({ montoCentavos, responsable }) =>
  `Se le devuelven ${formatoPesos(montoCentavos)} al cliente. ${EFECTO[responsable]}. Después no se puede cambiar.`

// --- Campos de los formularios ---

/**
 * @param r restaurante que se edita; sin él, es un alta
 * @param solicitud de donde se toman los datos del alta
 */
export const camposRestaurante = (r, solicitud) => [
  { nombre: 'nombre', etiqueta: 'Nombre', inicial: (r ?? solicitud)?.nombre },
  { nombre: 'giro', etiqueta: 'Giro', inicial: (r ?? solicitud)?.giro ?? '', ayuda: 'Por ejemplo: comida, farmacia o abarrotes' },
  { nombre: 'direccion', etiqueta: 'Dirección', inicial: (r ?? solicitud)?.direccion },
  { nombre: 'contacto', etiqueta: 'Contacto', inicial: (r ?? solicitud)?.contacto, ayuda: 'Teléfono o persona responsable' },
  {
    nombre: 'comisionPorcentaje',
    etiqueta: 'Comisión (%)',
    inicial: r?.comisionPorcentaje,
    modo: 'decimal',
    ayuda: r ? 'Solo cambia los pedidos que se registren después' : 'Vacía: se usa la comisión general',
  },
  ...(r
    ? [{
        nombre: 'preciosConIva',
        etiqueta: '¿Sus precios incluyen IVA?',
        inicial: r.preciosConIva ? 'SI' : 'NO',
        opciones: SI_NO,
        ayuda: 'Solo cuenta para las retenciones de Reglas. Pregúntale a su contador',
      }, {
        nombre: 'alcoholAutorizado',
        etiqueta: '¿Puede vender alcohol en la app?',
        inicial: r.alcoholAutorizado ? 'SI' : 'NO',
        opciones: SI_NO,
        ayuda: 'Revisa antes su licencia. También debe estar encendido en Reglas',
      }]
    : []),
]

/** La INE nunca se llena con la guardada: el servidor no la manda. */
export const camposRepartidor = (r, solicitud) => [
  { nombre: 'nombre', etiqueta: 'Nombre', inicial: (r ?? solicitud)?.nombre },
  { nombre: 'telefono', etiqueta: 'Teléfono', inicial: (r ?? solicitud)?.telefono, modo: 'tel' },
  {
    nombre: 'ine',
    etiqueta: 'Clave de elector (INE)',
    ayuda: r ? `Termina en ${r.ineTerminacion}. Déjala vacía para no cambiarla` : '18 letras y números, sin espacios',
  },
  {
    nombre: 'capital',
    etiqueta: 'Capital máximo ($)',
    inicial: r && centavosAPesos(r.capitalMaximoCentavos),
    modo: 'decimal',
    ayuda: r ? undefined : 'Vacío: se usa el capital por defecto',
  },
  ...(r
    ? [{
        nombre: 'deuda',
        etiqueta: 'Límite de deuda ($)',
        inicial: r.topeDeudaCentavos == null ? '' : centavosAPesos(r.topeDeudaCentavos),
        modo: 'decimal',
        ayuda: 'Solo para este repartidor. Vacío: el general, de Reglas. Con 0 no tiene límite',
      }]
    : []),
  ...(r?.tipoVehiculo === 'MOTOCICLETA'
    ? [
        { nombre: 'placas', etiqueta: 'Placas', inicial: r.placas },
        { nombre: 'licenciaVence', etiqueta: 'Vence la licencia', inicial: r.licenciaVence, tipo: 'date' },
        { nombre: 'seguroVence', etiqueta: 'Vence el seguro', inicial: r.seguroVence, tipo: 'date' },
      ]
    : []),
]

/** Propone el teléfono que ya verificó o, si no tiene, el de contacto cuando lleva 10 dígitos. */
export function camposAcceso({ telefonoAcceso, telefono, contacto }) {
  const digitos = (telefono ?? contacto ?? '').replace(/\D/g, '')
  const inicial = telefonoAcceso ?? (digitos.length === 10 ? digitos : '')
  return [{ nombre: 'telefonoAcceso', etiqueta: 'Teléfono al que se envía', inicial, modo: 'tel', ayuda: '10 dígitos, con WhatsApp. Cada teléfono es de una sola cuenta' }]
}

/** @param ahora para distinguir un enlace vencido de uno que todavía sirve */
export function textoAcceso({ telefonoAcceso, correoAcceso, conGoogle, enlaceVence }, ahora = new Date()) {
  if (!telefonoAcceso) return 'Todavía no puede entrar. Envíale un enlace para que elija cómo entrar.'
  if (!enlaceVence) {
    const formas = [conGoogle && 'Google', correoAcceso && `el correo ${correoAcceso}`].filter(Boolean).join(' o ')
    if (!formas) return 'Todavía no puede entrar. Envíale un enlace para que elija cómo entrar.'
    return `Entra con ${formas}. Su teléfono es ${telefonoAcceso}. Si pierde su acceso o cambia de teléfono, envíale otro enlace.`
  }
  return new Date(enlaceVence) > ahora
    ? `Todavía no elige cómo entrar. Enlace enviado al teléfono ${telefonoAcceso} (vence: ${formatoFechaHora(enlaceVence)})`
    : `No eligió cómo entrar y el enlace para el teléfono ${telefonoAcceso} ya venció. Envíale otro.`
}

export const prepararAcceso = (v) => obligatorio(v.telefonoAcceso, 'Escribe el teléfono al que se envía')

export const camposProducto = (p) => [
  { nombre: 'nombre', etiqueta: 'Producto', inicial: p?.nombre },
  { nombre: 'precio', etiqueta: 'Precio ($)', inicial: p && centavosAPesos(p.precioCentavos), modo: 'decimal' },
  { nombre: 'descripcion', etiqueta: 'Descripción (opcional)', inicial: p?.descripcion ?? '', ayuda: 'La ven los clientes en la app' },
  { nombre: 'seccion', etiqueta: 'Sección del menú (opcional)', inicial: p?.seccion ?? '', ayuda: 'Agrupa productos. Por ejemplo: Tacos, Bebidas o Combos' },
  { nombre: 'esAlcohol', etiqueta: '¿Es alcohol?', inicial: p?.esAlcohol ? 'SI' : 'NO', opciones: SI_NO, ayuda: 'Cerveza, vino o licor. En la app solo se vende con autorización de Pedimo, a mayores de 18 años' },
  { nombre: 'existencias', etiqueta: 'Cuántos quedan (opcional)', inicial: p?.existencias?.toString() ?? '', modo: 'numeric', ayuda: 'Bajan con cada pedido de la app y en 0 deja de verse. Lo que vendas en tu local réstalo aquí. Vacío: sin límite' },
]

export const CAMPOS_RECLAMO = [
  { nombre: 'motivo', etiqueta: 'Motivo del reclamo' },
  { nombre: 'evidencia', etiqueta: 'Evidencia', ayuda: 'Describe la foto o el mensaje que la respalda' },
  { nombre: 'monto', etiqueta: 'Monto a descontar ($)', modo: 'decimal', ayuda: 'Como máximo, los productos más el envío' },
]

export function prepararReclamo(v) {
  return {
    motivo: obligatorio(v.motivo, 'Escribe el motivo'),
    evidencia: obligatorio(v.evidencia, 'Escribe la evidencia'),
    montoDescontarCentavos: pesosACentavos(v.monto, 'el monto a descontar'),
  }
}

// --- Cortes ---

/** Día AAAA-MM-DD más (o menos) varios días. En UTC, para que no se recorra. */
export function sumarDias(dia, dias) {
  const fecha = new Date(`${dia}T00:00:00Z`)
  fecha.setUTCDate(fecha.getUTCDate() + dias)
  return fecha.toISOString().slice(0, 10)
}

/** @param hoy AAAA-MM-DD */
export function estadoCorte({ estimado, estado, plazoPago }, hoy) {
  if (estimado) return 'Estimado'
  if (estado === 'PAGADO') return 'Pagado'
  return hoy > plazoPago ? 'Plazo vencido' : 'Por pagar'
}
