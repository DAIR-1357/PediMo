# Plan: funciones de dinero

Decidido el 13 de diciembre de 2026 a partir de la tabla 4 de [comparacion-funciones.md](comparacion-funciones.md).

| # | Función | Opción elegida | Estado |
|---|---|---|---|
| 1 | Límite de deuda por repartidor | Lo pone el administrador en su ficha; vacío usa el general | Hecho |
| 2 | Cubrir pedidos que nadie llevó | Porcentaje de los productos, editable en Reglas | Hecho, en 0 |
| 3 | Reembolso al cliente | A la tarjeta o como saldo; en cada caso se elige quién lo paga | Hecho |
| 4 | Saldo del cliente | Se usa solo en el siguiente pedido, se puede quitar y no vence | Hecho |
| 5 | IVA de la comisión | Se suma al 10% | Hecho, apagado |
| 6 | Retención de ISR e IVA | Solo de ventas con tarjeta, con tasas editables | Hecho, en 0 |

**No se hace:** cuota de servicio variable, envío según la demanda ni planes de comisión.

## Reglas

- **Cubrir pedidos.** Solo los de la app, ya aceptados, que se cancelan porque ningún repartidor los tomó, en efectivo o con tarjeta. Con 35%, de $300 se abonan $105 en el corte, sin comisión. No son venta. Si cancela el negocio o el cliente, no aplica.
- **Reembolso.** Uno por reporte, al resolverlo, y solo de un pedido que el cliente pagó. Entre todos no pasan de lo que pagó. Al negocio y al repartidor solo se les cargan productos y envío: la cuota, la propina y la prioridad las responde Pedimo. El cliente no ve quién lo pagó.
- **A dónde va.** A la tarjeta, hasta lo que se cobró en ella. Lo demás, y todo lo pagado en efectivo, al saldo. Si Mercado Pago falla, se reintenta solo.
- **Un reclamo no es un reembolso.** Un reclamo aprobado le abona al negocio que ya le devolvió el dinero a su cliente. Para cobrarle al negocio se usa el reembolso.
- **Falla del negocio al recoger en el local.** Si el cliente no pudo recoger su pedido por culpa del negocio, el administrador elige esa causa. Se le devuelve todo al cliente, y el negocio no cobra ni paga comisión. No lleva multa. Mientras no se decide, el pedido no entra al corte; después entra en el siguiente. A domicilio se usa el reembolso a cargo del negocio.
- **Saldo.** Es una forma de pago, no un descuento: no cambia el total, la comisión, el mínimo ni el capital. En efectivo el repartidor cobra menos y Pedimo se lo abona en su cuenta. Con tarjeta siempre quedan al menos $10 por cobrar. Si el pedido se cancela o se rechaza, regresa. Si se cancela con cargo, la devolución va primero a la tarjeta.
- **Impuestos.** Cada corte usa las tasas que había al empezar su lunes y las guarda. El IVA va sobre la comisión menos los reclamos. Se retiene sobre la venta con tarjeta sin IVA: con RFC de 13 caracteres, la tasa con RFC; sin datos fiscales, la otra; a empresas, con RFC de 12, nada.

## El corte

Paga el negocio: comisión + IVA + reembolsos a su cargo + retenciones.
Tiene a favor: reclamos + saldo anterior + pedidos cubiertos + productos con tarjeta.

Si lo segundo es mayor, Pedimo le paga los productos con tarjeta y los pedidos cubiertos, menos lo que debe. Lo que sobre por reclamos pasa al siguiente corte.

## Dónde está

- Corte: `backend/src/calculos/corte.js` (`calcularNeto`) y `backend/src/cortes.js`.
- Reembolsos: `backend/src/reembolsos.js` y `backend/src/pagos/reembolsos.js`.
- Saldo: `backend/src/calculos/saldo.js` y `backend/src/saldoCliente.js`. La app hace la misma cuenta en `frontend/src/cliente/saldo.js`.
- Impuestos: `backend/src/calculos/impuestos.js` y `backend/src/impuestos.js`.
- Cubrir pedidos: `backend/src/vencimientos.js`. Límite propio: `backend/src/deudaRepartidor.js`.

## Pendiente fuera del código

- **Contador, antes de encender los impuestos:** tasas de 2026, a quién se le retiene, si aplica a empresas y si la cuota y la comisión de envío también llevan IVA. Pedimo calcula, pero no declara ni timbra.
- **Negocios:** avisarles antes de sumar el IVA. Por cada $300 de venta pasan de pagar $30 a $34.80.
- **Abogado:** las condiciones del saldo, y que el repartidor acepte por escrito los descuentos. Mientras tanto, elegir a Pedimo o al negocio como responsable.
- **Mercado Pago:** confirmar el cobro mínimo con tarjeta y probar dos devoluciones parciales del mismo pago con una cuenta de prueba.
