# Modelo de negocio: Pedimo frente a Uber Eats, DiDi Food y Rappi

Investigado el 12 de diciembre de 2026. Las cifras de las plataformas cambian: confirmarlas antes de usarlas. La comparación de funciones está en [comparacion-funciones.md](comparacion-funciones.md).

## Comparación

| Tema | Las plataformas | Pedimo | Decisión |
|---|---|---|---|
| Comisión al negocio | Uber: 25, 27 o 29% según plan [1]. DiDi: 30% + IVA en su ejemplo [2] | 10% | Dejar |
| Corte | DiDi: cierra domingo, paga martes, compensa efectivo con tarjeta [2] | Igual | Dejar |
| Efectivo | DiDi: el repartidor puede pagar en efectivo en la tienda y cobrar al cliente [13][14]; la tienda debe la comisión [2]. Uber: el repartidor acumula deuda y se bloquea al pasar de $1,500 [3] | El repartidor paga al negocio y cobra al cliente | Dejar |
| Cliente que no paga | Uber: el repartidor lo reporta en la app [3] | Igual, y el cliente queda bloqueado | Fase 1, hecha |
| Capital del repartidor | DiDi: si no le alcanza, lo reporta como "Efectivo insuficiente" y el pedido se reasigna [13] | No puede tomar más de lo que puede pagar | Fase 1, hecha |
| Cliente nuevo en efectivo | Sin dato | Tope de $300 hasta recibir 2 pedidos | Fase 1, hecha |
| El negocio no acepta | Rappi: a los 7 minutos cancela y desconecta la tienda [10]. DiDi: a los 5 minutos cancela [15]. Uber pausa la tienda tras varios seguidos sin aceptar [11] | A los 10 minutos se rechaza; con 2 seguidos se cierra la tienda | Hecho |
| Ningún repartidor lo toma | DiDi: si el repartidor tarda más de 10 minutos, lo reasigna a otro [12]. Sin dato del plazo para cancelar | Aviso a los 5 minutos; a los 20 se cancela sin costo, y Pedimo puede cubrirle al negocio un porcentaje, hoy en 0. Si lo suelta antes de recogerlo, regresa a la lista | Hecho |
| Cancelar | Uber: gratis hasta que el negocio acepta; después, reembolso parcial [4] | Gratis hasta que acepta; después, solo con tarjeta: paga 50% de los productos, la cuota y, si un repartidor ya lo tomó, el envío | Hecho |
| Reembolso al cliente | Uber: parcial si ya se aceptó [4] | Al resolver su reporte, a la tarjeta o como saldo. Se elige quién lo paga: negocio, repartidor o Pedimo | Hecho |
| Cuota de servicio | De $12 a $16 en un platillo de $175 [5] | Fija, $5 | Fase 2, hecha |
| Propina | Aparte del total [5] | 100% del repartidor | Fase 2, hecha |
| Pedido pequeño | Cargo extra [5] | Mínimo por negocio, sin cargo | Fase 2, hecha |
| Promociones | DiDi cobra comisión sobre el precio rebajado [2]; Uber, sobre el original [6] | Las paga el negocio; comisión sobre lo rebajado | Fase 3, hecha |
| Mandados | DiDi Entrega: hasta 10 kg y $2,000 de valor [7]. RappiFavor: unos $45 hasta 4 km, fuente no oficial [8] | No | No agregar |
| Membresías, planes y tarifa por demanda | Sí | No | No agregar |

No se encontró en fuentes confiables la comisión vigente de Rappi en México ni sus reglas de efectivo.

## Por resolver fuera del código

- **Contador, antes de encender la tarjeta.** DiDi retiene ISR e IVA a tiendas de persona física en pedidos con tarjeta, y cobra IVA sobre su comisión [2]. Pedimo ya puede calcular las dos cosas en el corte, pero están apagadas y no declara ni timbra. Confirmar tasas de 2026, si RESICO aplica y si la cuota y el envío llevan IVA. Detalle en [plan-dinero.md](plan-dinero.md).
- **Abogado.** Confirmar qué obliga a Pedimo la reforma laboral de plataformas [9].
- **Mercado Pago.** Su comisión la absorbe Pedimo. Confirmar la tarifa real en la cuenta.

## Fuentes

1. Uber Eats, precios en México: https://merchants.ubereats.com/mx/en/pricing
2. DiDi Food, detalle de ventas (muestra datos de 2023): https://web.didiglobal.com/mx/restaurantes/ganancias.pdf
3. Uber, entregas en efectivo: https://www.uber.com/mx/en/drive/delivery/cash-delivery/
4. Uber Eats, cancelaciones (no indica país): https://help.uber.com/es/h/78c4c326-15ba-4d6a-9fd2-d8724f525477
5. Expansión, 5 de octubre de 2026 (un solo pedido de ejemplo): https://expansion.mx/tecnologia/2026/10/05/pedir-comida-app-cuotas-servicio-profeco
6. Uber Eats, promociones: https://help.uber.com/en/merchants-and-restaurants/article/uber-eats-manager-marketing-tool-faqs?nodeId=5f18d2e8-8a18-42a5-b100-7ff9b470807d
7. DiDi Entrega: https://h5.didiglobal.com/silver-bullet-online/dyE9Gg8gUexEQpvgjnNTH
8. Transportamex, RappiFavor: https://transportamex.com/aplicacion/rappi/favor/
9. Uber, regulación laboral: https://www.uber.com/mx/es/drive/regulacion-laboral
10. Rappi, órdenes sin responder: https://merchants.rappi.com/es-mx/por-que-se-generan-las-ordenes-canceladas-y-cuales-son-los-tipos-de-rechazo-en-rappi
11. Uber Eats, pausa automática (página de Australia; no da el número): https://www.uber.com/au/en/blog/automatic-pausing-for-merchants
12. DiDi Food, preguntas de restaurantes: https://web.didiglobal.com/mx/food/restaurantes/preguntas-frecuentes
13. DiDi Food, pedidos en efectivo (repartidores; vista en el buscador): https://web.didiglobal.com/mx/food/repartidores/preguntas-frecuentes/pedidos-en-efectivo/
14. DiDi Food, habilitar el efectivo (restaurantes; vista en el buscador): https://web.didiglobal.com/mx/food/restaurantes/guias/paso-a-paso-para-habilitar-el-pago-en-efectivo-para-tus-pedidos/
15. DiDi Food, cómo funciona una orden: https://web.didiglobal.com/mx/guias/como-funciona-una-orden/
