# Plan: validaciones y funciones que faltaban

Decidido el 13 de diciembre de 2026, al comparar [comparacion-funciones.md](comparacion-funciones.md) con el código.

| # | Función | Opción elegida | Estado |
|---|---|---|---|
| 1 | Licencia y seguro vencidos | Avisa 15 días antes y el día que vence; vencido, no toma pedidos en motocicleta | Hecho |
| 2 | Renovar documentos | Los manda desde su perfil y el administrador aprueba | Hecho |
| 3 | Pedido atorado | Aviso a los 30 min sin recoger y 60 sin entregar, editables en Reglas | Hecho |
| 4 | Límite por IP | 30 entradas fallidas cada 15 min y 10 códigos por hora | Hecho. Falta saber cuántos proxies hay |
| 5 | Bloquear a un cliente | A mano, con motivo, desde Clientes | Hecho |
| 6 | Pedido propio | Un repartidor no ve ni toma uno con su mismo teléfono | Hecho |
| 7 | Eliminar la cuenta | El cliente, al momento; repartidor y negocio la piden y el administrador la cierra | Hecho |
| 8 | Selfie del repartidor | Cada ciertos días, la compara una persona | Hecho, apagada |
| 9 | Alcohol | Solo negocios autorizados y mayores de 18 años | Hecho, apagado |
| 10 | Medicamentos con receta | No se venden; el administrador quita el producto | Hecho |
| 11 | Favoritos | Corazón en el negocio y sección en Inicio | Hecho |
| 12 | Existencias y horario por producto | Opcionales, solo en la app | Hecho |
| 13 | Agotado en un pedido ya hecho | El cliente elige al pedir; por defecto, cancelar | Hecho |

**No se hace:** pedidos grupales, membresías, dejar en la puerta, anuncios, IA y mandados.

## Reglas

- **Documentos.** El que vence hoy todavía sirve. Uno que vence con pedidos en curso los termina. A las altas manuales sin fechas no se les bloquea: el panel las marca "Sin documentos".
- **Atorado.** Sin recoger cuenta desde que lo tomó o desde que debía estar listo, lo último. El administrador lo regresa a la lista, lo cancela o lo marca entregado, con motivo. También puede hacerlo antes de que se marque atorado. Cancelado y ya recogido: con tarjeta queda por resolver; en efectivo no bloquea al cliente. Antes hay que llamar al repartidor: pudo entregarlo sin señal.
- **Cliente bloqueado a mano.** Entra y ve sus pedidos, pero no puede pedir.
- **Eliminar la cuenta.** El cliente no puede con pedidos en curso, un pago o un reporte sin resolver, o una devolución pendiente. Pierde su saldo, y se le avisa. Se borran sus datos, también de sus pedidos y de la auditoría; quedan montos, fechas y cortes. Si estaba bloqueado, se guarda un hash de su teléfono para que siga bloqueado en una cuenta nueva. Quien la elimina y crea otra sí puede volver a usar un cupón limitado por cliente.
- **Selfie.** En Reglas, cada cuántos días; en 0 no se pide. Trabaja mientras se revisa. Rechazada, no toma pedidos hasta que se apruebe otra. Se borra 30 días después de revisada. Cambiar la foto de perfil también pasa por revisión.
- **Alcohol.** Se enciende en Reglas y se autoriza a cada negocio. El cliente declara su edad y quien entrega confirma que vio una identificación, antes de la clave; no se guarda. Si es menor o no se identifica, se cancela: el dinero se trata como en cliente ausente, sin bloquearlo. Solo en pedidos de la app, no en los que registra el negocio.
- **Reglas del menú.** El negocio las acepta la primera vez que aparece en la app. Los que ya aparecían las aceptan si se apagan y vuelven a aparecer.
- **Existencias.** Vacío es sin límite; en 0 el producto deja de verse. Se descuentan al pedir y regresan si el pedido se rechaza o se cancela sin cargo antes de recogerlo. Lo vendido en el local lo resta el negocio a mano.
- **Horario por producto.** En un pedido programado cuenta la hora de entrega.
- **Agotado.** El negocio quita renglones completos al aceptar, solo si el cliente lo permitió y queda algo que mandar. Cambian los productos, la comisión y el total; no cambian envío, cuota, propina ni prioridad, y no se vuelve a exigir el mínimo. El cupón se conserva, sin pasar de los productos y el envío que quedan. La diferencia va primero a la tarjeta y lo demás a su saldo; en efectivo, paga menos. Sus existencias no regresan.

Ejemplo: $300 en productos a 2 km. El cliente paga $335 y la comisión es de $30. Si se quitan $100, paga $235 y la comisión es de $20. El repartidor sigue ganando $27.

## Dónde está

- Documentos y selfie: `backend/src/documentos.js` y `backend/src/revisiones.js`.
- Atorado: `backend/src/destrabar.js`. Límite por IP: `backend/src/limiteIp.js`. Pedido propio: `backend/src/pedidoPropio.js`.
- Eliminar: `backend/src/eliminarCuenta.js` y `backend/src/cierreCuentas.js`. Página: `#/eliminar-cuenta`.
- Qué productos se ven: `backend/src/productosApp.js` y `backend/src/existencias.js`.
- Agotado: `backend/src/quitarAgotados.js` y `backend/src/calculos/quitarProductos.js`.

## Pendiente fuera del código

- **Abogado:** aviso de privacidad (selfies, favoritos, eliminar la cuenta), venta de alcohol y cuánto tiempo conservar los registros de una cuenta eliminada.
- **Google Play:** poner la dirección de `#/eliminar-cuenta` en el formulario de seguridad de datos.
- **Servidor:** poner en `PEDIMO_PROXIES` cuántos proxies hay. Mal puesto, todos comparten el límite o se puede evadir.
- **Respaldos:** los anteriores conservan datos de las cuentas eliminadas.
- **Antes de encender el alcohol:** subir `PEDIMO_APP_VERSION_MINIMA`. Una app anterior no puede confirmar la edad.
- **Sin decidir:** el negocio puede cancelar un pedido ya aceptado, hasta antes de que lo recojan, sin consecuencia ni límite.
