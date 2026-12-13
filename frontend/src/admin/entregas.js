// Dinero entre Pedimo y un repartidor: el efectivo que entrega y lo que Pedimo le paga.

import { crearEnvioSeguro } from './envioSeguro.js'

const entregas = crearEnvioSeguro({
  prefijo: 'pedimo.entregaSinRespuesta',
  limpiar: ({ idRegistro, montoCentavos }) =>
    typeof idRegistro === 'string' && Number.isSafeInteger(montoCentavos) ? { idRegistro, montoCentavos } : null,
  registrar: async (api, repartidorId, envio) => (await api.registrarEntrega(repartidorId, envio)).entrega,
})
export const leerEntregaSinRespuesta = entregas.leer
export const enviarEntrega = entregas.enviar

const pagos = crearEnvioSeguro({
  prefijo: 'pedimo.pagoSinRespuesta',
  limpiar: ({ idRegistro, montoCentavos, comprobante }) =>
    typeof idRegistro === 'string' && Number.isSafeInteger(montoCentavos) && typeof comprobante === 'string'
      ? { idRegistro, montoCentavos, comprobante }
      : null,
  registrar: async (api, repartidorId, envio) => (await api.registrarPagoRepartidor(repartidorId, envio)).pago,
})
export const leerPagoSinRespuesta = pagos.leer
export const enviarPago = pagos.enviar
