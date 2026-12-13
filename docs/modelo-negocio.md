# Modelo de negocio: Pedimo frente a Uber Eats, DiDi Food y Rappi

Investigado el 12 de diciembre de 2026. Las cifras de las plataformas cambian: confirmarlas antes de usarlas.

## Comparación

| Tema | Las plataformas | Pedimo | Decisión |
|---|---|---|---|
| Comisión al negocio | Uber: 25, 27 o 29% según plan [1]. DiDi: 30% + IVA en su ejemplo [2] | 10% | Dejar |
| Corte | DiDi: cierra domingo, paga martes, compensa efectivo con tarjeta [2] | Igual | Dejar |
| Efectivo | DiDi: la tienda recibe el efectivo y debe la comisión [2]. Uber: el repartidor acumula deuda y se bloquea al pasar de $1,500 [3] | El repartidor paga al negocio y cobra al cliente | Dejar |
| Cliente que no paga | Uber: el repartidor lo reporta en la app [3] | Igual, y el cliente queda bloqueado | Fase 1, hecha |
| Capital del repartidor | Sin dato | No puede tomar más de lo que puede pagar | Fase 1, hecha |
| Cliente nuevo en efectivo | Sin dato | Tope de $300 hasta recibir 2 pedidos | Fase 1, hecha |
| Cancelar | Uber: gratis hasta que el negocio acepta; después, reembolso parcial [4] | Gratis hasta que acepta; después ya no se puede desde la app | Dejar |
| Cuota de servicio | De $12 a $16 en un platillo de $175 [5] | Fija, $5 | Fase 2, hecha |
| Propina | Aparte del total [5] | 100% del repartidor | Fase 2, hecha |
| Pedido pequeño | Cargo extra [5] | Mínimo por negocio, sin cargo | Fase 2, hecha |
| Promociones | DiDi cobra comisión sobre el precio rebajado [2]; Uber, sobre el original [6] | Las paga el negocio; comisión sobre lo rebajado | Fase 3 |
| Mandados | DiDi Entrega: hasta 10 kg y $2,000 de valor [7]. RappiFavor: unos $45 hasta 4 km, fuente no oficial [8] | Comprar o llevar, en efectivo | Fase 4 |
| Membresías, planes y tarifa por demanda | Sí | No | No agregar |

No se encontró en fuentes confiables la comisión vigente de Rappi en México ni sus reglas de efectivo.

## Por resolver fuera del código

- **Contador, antes de encender la tarjeta.** DiDi retiene ISR e IVA a tiendas de persona física en pedidos con tarjeta, y cobra IVA sobre su comisión [2]. Pedimo no calcula nada de eso. Confirmar tasas de 2026 y si RESICO aplica.
- **Abogado.** Confirmar qué obliga a Pedimo la reforma laboral de plataformas [9], y revisar el texto de mandados.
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
