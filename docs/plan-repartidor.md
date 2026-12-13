# Plan: funciones del repartidor

Decidido el 13 de diciembre de 2026 a partir de la tabla 3 de [comparacion-funciones.md](comparacion-funciones.md).

| # | Función | Opción elegida | Estado |
|---|---|---|---|
| 1 | Rutas | Botón que abre Google Maps, al negocio y al cliente | Hecho |
| 2 | Cliente ausente | Se le avisa y se esperan 10 minutos, editables en Reglas | Hecho |
| 3 | Ausente en efectivo | El cliente de la app queda bloqueado a la primera | Hecho |
| 4 | Emergencia | Llama al 911 y avisa a Pedimo | Hecho |
| 5 | Ganancias | Por semana y por día, con historial de pedidos | Hecho |
| 6 | Cobrar su saldo | Sigue el martes; guarda su CLABE | Hecho |
| 7 | Pagar su deuda | Transferencia o depósito con foto, y ficha de Oxxo por Mercado Pago | Hecho. La ficha espera que se active Mercado Pago |
| 8 | Límite de deuda | $300, editable en Reglas | Hecho |
| 9 | Meta semanal | Una sola meta para todos | Hecho, apagada |
| 10 | Referidos | Bono solo para quien invita | Hecho, apagado |
| 11 | Demanda | Horas con más pedidos y mapa de negocios activos | Hecho |
| 12 | Aceptar en automático | Lo enciende el repartidor | Hecho |
| 13 | Seguro de accidentes | Pantalla lista, oculta hasta capturar una póliza vigente | Hecho, oculto |

**No se hace:** auto, niveles y pago anticipado.

## Reglas

- **Ausente.** La espera empieza con señal, en el punto de entrega. En efectivo, el repartidor regresa los productos al negocio y no cobra el envío. Con tarjeta, lo decide el administrador.
- **Límite de deuda.** Al llegar a él no toma pedidos en efectivo, ni los del negocio con productos ya pagados, porque ahí cobra el envío. Los de tarjeta sí. Un comprobante sin revisar no lo desbloquea.
- **Comprobantes.** Hasta 5 en revisión y hasta $10,000 cada uno. No se repite método y folio. La foto se borra a los 90 días de revisada. La ficha es desde $10 y dura 3 días.
- **Meta.** Un cambio en Reglas aplica desde el lunes siguiente. Los bonos los paga Pedimo y se restan en el reporte de utilidad.
- **Automático.** Solo si no lleva ningún pedido. Tiene 3 minutos para tocar "Voy por él"; si no, el pedido regresa a la lista, se apaga su modo y el plazo del cliente no se reinicia. Nunca recibe uno que ya soltó. Entre varios, primero quien lleva más tiempo sin recibir uno. Si el cliente cancela con cargo antes de que confirme, no paga el envío y el repartidor no lo cobra.
- **Demanda.** Últimas 4 semanas, desde 30 pedidos. Se muestran niveles y nunca cantidades, para no revelar las ventas de nadie.

## Dónde está

- Tomar un pedido, a mano o en automático: `backend/src/tomarPedido.js` y `backend/src/repartir.js`.
- Deuda: `backend/src/deudaRepartidor.js`, `backend/src/pagos/deudas.js` y `backend/src/calculos/deuda.js`.
- Bonos: `backend/src/bonos.js` y `backend/src/calculos/bonos.js`.
- Ganancias y demanda: `backend/src/calculos/ganancias.js` y `backend/src/calculos/demanda.js`.

## Pendiente fuera del código

- Datos reales de la cuenta de Pedimo, en Reglas. Confirmar con el banco que acepta depósitos en Oxxo a esa tarjeta.
- Activar Mercado Pago y confirmar el mínimo, la vigencia y la comisión de las fichas.
- Cotizar el seguro de accidentes y capturarlo solo cuando esté contratado.
- Definir quién atiende el panel en el horario de reparto: la emergencia solo se ve con el panel abierto.
- Con el abogado: el aviso de privacidad cambió por Google Maps, las emergencias, la CLABE, los comprobantes y las invitaciones. Con el contador: los bonos.
- Probar en un teléfono Android: Google Maps, el 911, la foto del comprobante y el aviso de un pedido asignado.
