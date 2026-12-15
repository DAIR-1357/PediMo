# Funciones de Pedimo frente a Uber Eats, Rappi y DiDi Food

Investigado el 12 de diciembre de 2026 en páginas públicas, sin revisar las apps por dentro. Las reglas de dinero y sus decisiones están en [modelo-negocio.md](modelo-negocio.md).

Casi todo lo que hace Pedimo lo tiene al menos una de las tres. Lo propio está en cuidar el efectivo y trabajar sin señal. Del lado del cliente ya está lo que más faltaba; recoger en el local y que reciba otra persona dependen de encender el pago con tarjeta.

## Cómo leer las tablas

- **Sí**: en Pedimo, está en el código. En las otras, lo dice la fuente indicada.
- **Parcial**: existe con límites, o la fuente es de otro país, antigua o indirecta.
- **Sin dato**: no se encontró fuente. No significa que no lo tengan.

En Pedimo, la tarjeta solo se ha probado simulada, y WhatsApp espera la cuenta de Meta: sin ella nadie puede crear su cuenta.

## 1. Cliente

| Función | Pedimo | Uber Eats | Rappi | DiDi Food |
|---|---|---|---|---|
| Ver negocios y menú | Sí, sin cuenta | Sí [U1] | Sí [R1] | Sí [D1] |
| Giros además de comida | Sí | Sí [U1] | Sí [R1] | Sí, DiDi Shop [D15] |
| Buscar negocios y productos | Sí, aunque falten acentos o haya errores al escribir | Sin dato | Sí, con IA [R1] | Sin dato |
| Ordenar por tiempo de entrega | Sí, abiertos primero | Sin dato | Sin dato | Sí [D1] |
| Horario y próxima apertura | Sí | Sin dato | Sin dato | Sin dato |
| Tiempo estimado | Sí, aproximado | Sí [U1] | Sin dato | Sí [D1] |
| Teléfono verificado | Sí, por WhatsApp | Sin dato | Sin dato | Sin dato |
| Varias direcciones con punto en el mapa | Sí | Sin dato | Sin dato | Parcial: elige dirección [D1] |
| Carrito | Sí, de un solo negocio | Sí, y sugiere otras tiendas con un solo envío [U6] | Sin dato | Sin dato |
| Notas por producto | Sí, texto libre | Parcial: si el negocio lo activa; fuente de Chile [U8] | Sin dato | Sin dato |
| Elegir opciones (tamaño, salsa, extras) | Sí, con cargo extra | Sin dato | Sin dato | Parcial: fuente de Colombia [D16] |
| Combos | Sí, como producto con opciones | Sin dato | Sin dato | Sí [D2] |
| Efectivo al recibir | Sí | Sí [U2] | Sí [R9], menos en Turbo [R10] | Sí [D5] |
| Tarjeta en línea | Parcial: sin activar | Sí [U2] | Sí [R9] | Sí [D7] |
| Propina | Sí, antes de pedir, hasta $200 | Sí [U15] | Sí [R2] | Parcial: "Agradecimientos" [D3] |
| Descuentos del negocio | Sí, de 5 a 70% | Sí [U4] | Sí [R4] | Sí [D1] |
| Cupones | Sí, los paga Pedimo | Parcial: fuente de Chile [U8] | Sí [R4] | Sí [D1] |
| Envío gratis | Parcial: con cupón | Sí, con Uber One [U1] | Sí [R4] | Sí, con DiDi Club [M1] |
| Membresía | No (descartada) | Sí [M1] | Sí [M1] | Sí [M1] |
| Pedido mínimo | Sí, sin cargo extra | Parcial: cobra cargo [U15] | Sin dato | Sin dato |
| Avisar si cambió el total antes de pedir | Sí | Sin dato | Sin dato | Sin dato |
| Seguimiento por etapas | Sí | Sí [U1] | Sí [R1] | Sí [R9] |
| Repartidor en el mapa | Sí, con su app abierta | Sí [U1] | Parcial: "tiempo real" [R1] | Sin dato |
| Aviso de "ya casi llega" | Sí, a 300 m | Parcial: avisa al llegar [U1] | Sin dato | Sin dato |
| Clave para recibir el pedido | Sí, en todos | Parcial: en algunos; México sin confirmar [U12] | Parcial: fuente de Perú [R11] | Parcial: en DiDi Entrega; en comida, sin confirmar [D12] |
| Cancelar | Sí, gratis hasta que el negocio acepta; después, con cargo y solo con tarjeta | Sí, y después con reembolso parcial [U13] | Sin dato | Sí [D2] |
| Pedir reembolso con fotos | Sí, reporte con hasta 3 fotos; se devuelve a la tarjeta o como saldo | Sin dato | Sin dato | Sí [D2] |
| Chat o llamada con el repartidor | Sí, chat mientras lleva el pedido; sin llamada | Parcial: fuentes de 2018 y Argentina [U10] [U11] | Sin dato | Sí [D10] |
| Calificaciones y reseñas | Parcial: estrellas a negocio y repartidor; los comentarios los leen Pedimo y el negocio, no se publican | Parcial: fuente de Chile [U8] | Sí [R4] | Sí, por platillo y con fotos [D17] |
| Volver a pedir con un toque | Sí, llena el carrito para revisarlo | Sin dato | Sin dato | Sin dato |
| Programar para después | Parcial: solo para el mismo día | Sí [U1] | Sí [R1] | Parcial: algunas tiendas de DiDi Shop [D15] |
| Recoger en el local | Sí, solo con tarjeta y si el negocio lo activa | Sí [U1] | Parcial [R7] | Parcial: algunas ciudades, solo con tarjeta [D7] |
| Pedido grupal | No | Sí [U5] | Parcial: fuente de Perú [R12] | Sin dato |
| Dejar en la puerta | No | Sí [U7] | Sin dato | Parcial: "método de entrega indicado por el usuario" [D4] |
| Entrega prioritaria | Sí, $10, todo para el repartidor | Parcial: $19 en 2023 [U19] | Sí [M2] | Sin dato |
| Regalos y cuentas de menores | Parcial: puede recibirlo otra persona, con tarjeta; sin cuentas de menores | Sí [U6] [U19] | Sin dato | Sin dato |
| Mandados | No (descartado) | Sin dato | Sí, RappiFavor [R1] | Sí, DiDi Entrega [D12] |
| Tarjeta propia | No | Sin dato | Sí [R1] | Parcial: DiDi Card [R9] |
| Soporte | Sí, reporte por pedido con respuesta; WhatsApp y llamada, falta el número | Parcial: chat, fuente de terceros [U16] | Sí [R1] | Sí [D2] |
| App de iPhone | No: la web, con guía para instalarla | Sí [U1] | Sí [R1] | Sí [D1] |

## 2. Negocio

| Función | Pedimo | Uber Eats | Rappi | DiDi Food |
|---|---|---|---|---|
| Alta en línea | Sí, la revisa el administrador | Sí [U8] | Sí [R6] | Sí, con IA [D11] |
| Menú, precios, secciones y fotos | Sí | Sí [U8] | Sí [R4] | Sí [D2] |
| Desactivar un producto agotado | Sí, a mano, o solo al llegar a 0 sus existencias | Sí [U9] | Sí [R3] | Sin dato |
| Horario semanal | Sí | Sí [U8] | Sí [R3] | Parcial: fuente de Colombia [D16] |
| Horarios de días festivos | Sí, por fecha: cerrado u otro horario | Sin dato | Sí [R3] | Sin dato |
| Cerrar o pausar la tienda | Sí: 15, 30 o 60 min, o por hoy, y se abre sola | Sin dato | Sí, por un rato o todo el día [R7] | Parcial: 10 min, fuente de Colombia [D16] |
| Tiempo de preparación | Sí, y se ajusta al aceptar | Sí [U8] | Sin dato | Sí [D2] |
| Aceptar o rechazar | Sí, con motivo | Sí [U9] | Sí [R8] | Sí [D8] |
| Límite para aceptar | 10 min, editable | Sin dato | 7 min [R6] | 5 min [D8] |
| Cierre por no responder | Sí, con 2 seguidos | Parcial: fuente de Australia [U14] | Sí [R6] | Sin dato |
| Botón de "pedido listo" | Sí, opcional; avisa al repartidor | Sin dato | Sin dato | Sí [D2] |
| Ver cuánto falta para que llegue el repartidor | Sí, en un mapa | Parcial: sigue las entregas [U9] | Sin dato | Sí, y su teléfono [D2] |
| Código entre tienda y repartidor | Sí, se compara a la vista | Sin dato | Sin dato | Sí [D4] |
| Enviar pedidos de teléfono o WhatsApp | Sí, incluido | Sí, Uber Direct: $49 más impuestos hasta 3 km en 2023 [U3] | Parcial: Rappi Cargo, Colombia [R13] | Parcial: DiDi Entrega Business; su página no se pudo leer [D18] |
| Reparto con personal propio | No | Sin dato | Sí [R7] | Sin dato |
| Crear promociones | Sí, porcentaje por producto o menú | Sí [U8] | Sí, también envío gratis y cupones [R4] | Parcial: combos [D2] |
| Anuncios pagados | No | Sí [U4] | Sí, RappiAds [R4] | Sin dato |
| Ventas | Sí, por día y semana | Sí [U8] | Sí [R3] | Sí [D6] |
| Análisis de desempeño | Parcial: más vendidos, horas, promedio y rechazados por semana | Sí [U8] | Sí [R4] | Sin dato |
| Corte semanal | Sí: domingo, plazo martes | Parcial: lunes, fuente de Chile [U8] | Sí: pago miércoles o jueves [R5] | Sí: domingo, pago martes [D6] |
| Descargar reportes | Sí: pedidos en CSV y corte en PDF | Sí [U8] | Sí [R5] | Sí [D2] |
| Facturas e impuestos | Parcial: pide la factura de su comisión, que el administrador hace aparte; el corte puede calcular IVA e ISR | Sí [U8] | Sin dato | Parcial: calcula IVA e ISR [D6] |
| Varios usuarios | Sí: dueño y empleados | Sí [U8] | Sí [R3] | Sí [D2] |
| Impresora o caja | Parcial: ticket de 58 u 80 mm desde el navegador | Parcial: caja, fuente de Australia [U9] | Sin dato | Sí, terminal que imprime [D11] |
| Atender comentarios de clientes | Parcial: los lee sin saber de quién son; no responde | Sí [U8] | Sí [R3] | Sin dato |
| Asistente de IA | No | Sin dato | Sí, LINA [R14] | Sí, DiMi [D11] |
| Soporte | Sí, reporte por pedido con respuesta | Sí [U3] | Sí [R3] | Sí [D2] |

## 3. Repartidor

| Función | Pedimo | Uber Eats | Rappi | DiDi Food |
|---|---|---|---|---|
| Vehículos | Moto o bicicleta | También auto [U7] | Sin dato | También auto [D9] |
| Documentos revisados | Sí | Sí [U7] | Sí [R2] | Sí [D9] |
| Seguro obligatorio en moto | Sí | Sin dato | Sin dato | No aparece en su lista [D9] |
| Conectarse cuando quiera | Sí, se apaga a las 4 horas | Sí [U7] | Sí [R2] | Sí [D14] |
| Cómo recibe pedidos | Elige de una lista; puede aceptar en automático | Se le ofrecen [U3] | Le llegan [R2] | Le llegan; puede aceptar en automático [D3] |
| Ver ganancia y propina antes de tomar | Sí | Sin dato | Sin dato | Sin dato |
| Varios pedidos a la vez | Sí, máximo 2 | Parcial: solo se menciona [U10] | Sin dato | Sí, los combina [D14] |
| Pagar en la tienda y cobrar al cliente | Sí | No: queda como deuda [U2] | Parcial: Rappi le da dinero para comprar [R2] | Sí [D5] |
| Si no le alcanza el dinero | No lo puede tomar | No aplica | "No necesitas ninguna base de dinero" [R2] | Lo reporta y se reasigna [D5] |
| Soltar un pedido | Sí, antes de recoger | Sin dato | Sin dato | Parcial: por falta de efectivo [D5] |
| Reportar que el cliente no pagó | Sí | Sí [U2] | Sin dato | Sin dato |
| Cliente ausente | Sí: avisa, espera 10 min y cancela | Parcial: temporizador, fuente de Argentina [U10] | Sin dato | Sí: 10 min y dos llamadas [D10] |
| Trabajar sin señal | Sí, se envía después | Sin dato | Sin dato | Sin dato |
| Navegación y rutas | Sí, abre Google Maps | Sí [U7] | Sin dato | Sí [D14] |
| Ganancias e historial | Sí, por día y semana, con cada pedido | Sí [U7] | Sin dato | Sí [D14] |
| Pago semanal | Sí, manual, a su CLABE | Sí, y retiro inmediato [U7] | Sí [R2] | Parcial: transferencia, sin decir cada cuánto [D13] |
| Pagar su deuda en Oxxo o en línea | Parcial: transferencia o depósito con foto; la ficha de Oxxo, sin activar | Sí [U2] | Sin dato | Sí [D13] |
| Metas, bonos y referidos | Parcial: una meta semanal y bono por invitar, apagados | Sin dato | Sí [R2] | Sí [D19] |
| Niveles | No (descartado) | Parcial: conductores [U17] | Sin dato | Sí [D3] |
| Zonas de demanda | Sí: horas y negocios activos, sin cantidades | Sin dato | Sin dato | Sí [D19] |
| Botón de emergencia | Sí: llama al 911 y avisa a Pedimo | Sí [U7] | Sin dato | Sí [D20] |
| Seguro de accidentes de la plataforma | No: la pantalla está lista, falta contratarlo | Sí [U7] | Sí [R2] | Parcial [D3] |

## 4. Dinero

| Regla | Pedimo | Uber Eats | Rappi | DiDi Food |
|---|---|---|---|---|
| Comisión al negocio | 10%; se le puede sumar el IVA, apagado | 25, 27 o 29% [U4] | Sin dato oficial | 30% + IVA en su ejemplo [D21] |
| Cuota de servicio al cliente | $5 fija | Sí, variable [U15] | Sí [M1] | Parcial: las fuentes se contradicen [U15] [D1] |
| Comisión con promoción | Sobre el precio rebajado | Sobre el original [U18] | Sin dato | Sobre el rebajado [D21] |
| Propina para el repartidor | 100% | Sin dato | 100% [R2] | 100% de "Agradecimientos" [D3] |
| Tarifa de envío | Fija por distancia: de $20 a $55, hasta 4.5 km | Sin dato | Según zona y demanda [R9] | Sin dato |
| Cliente nuevo en efectivo | Tope de $300 y un pedido a la vez | Sin dato | Sin dato | Sin dato |
| Cliente que no paga | Bloqueado hasta revisión, también si no sale | Sin dato | Sin dato | Sin dato |
| Deuda máxima del repartidor | $300, editable y distinta para cada repartidor: ya no toma pedidos en efectivo | $1,500 [U2] | Sin dato | Según ciudad y nivel [D13] |
| Pedidos cancelados | Con tarjeta y ya recogido, el negocio cobra menos su 10%. Si ningún repartidor lo toma, Pedimo puede cubrir un porcentaje, hoy en 0 | Sin dato | Cubre 35% en la mayoría de los casos [R5] | Paga quien cancela [D8] |
| Quién paga un reembolso | El administrador lo elige: negocio, repartidor o Pedimo | Sin dato | Sin dato | Sin dato |
| Retener impuestos al negocio | Sí, en ventas con tarjeta, con tasas editables; apagado | Sin dato | Sin dato | Sí, ISR e IVA [D21] |

Las tarifas de Pedimo son las de la carga inicial; el administrador las puede cambiar.

## 5. Administración de Pedimo

Las plataformas no publican sus paneles internos: no se puede comparar.

- **Altas:** solicitudes, documentos cifrados, aprobar, rechazar con motivo, suspender y dar de baja.
- **Pedidos:** los del día, los que necesitan atención, desbloquear la clave y decidir quién causó una cancelación.
- **Dinero:** cortes, reclamos, reembolsos a clientes, entregas de efectivo, comprobantes de depósito, pagos y bonos a repartidores, impuestos y reporte de utilidad.
- **Reglas:** tarifas, cuota, plazos y tope de cliente nuevo, con historial.
- **Control:** clientes bloqueados, soporte, emergencias y auditoría.

### Validaciones

De las otras tampoco se buscaron fuentes para esta tabla.

| Validación | Pedimo |
|---|---|
| Licencia y seguro vigentes | Sí, en motocicleta: vencidos, no toma pedidos |
| Que quien trabaja sea el dueño de la cuenta | Parcial: selfie que compara una persona, apagada |
| Pedido que un repartidor tomó y no avanza | Sí: se avisa y el administrador lo destraba |
| Pedido propio del repartidor | Sí, por teléfono igual |
| Límite de intentos para entrar y pedir códigos | Sí, por cuenta y por IP |
| Bloquear a un cliente | Sí, por no pagar o a mano |
| Edad para comprar alcohol | Sí, al pedir y al entregar; venta apagada |
| Medicamentos con receta | No se venden: lo acepta el negocio y el administrador los quita |
| No vender más de lo que hay | Sí, si el negocio captura sus existencias |
| Producto agotado después de pedir | Sí: el cliente elige entre quitarlo o cancelar |
| Eliminar la cuenta | Sí, en la app y en la web |
| Cancelaciones del negocio ya aceptado el pedido | No hay límite ni consecuencia |

## 6. Lo que no se encontró en las otras

No prueba que no exista: solo que no lo publican.

1. Revisar el capital del repartidor antes de tomar el pedido. En DiDi se reporta después de aceptarlo.
2. Tope en efectivo para clientes nuevos, con reglas editables.
3. Marcar recogido y entregado sin señal, incluida la clave.
4. Plazo publicado si nadie toma el pedido: aviso a los 5 minutos y cancelación sin costo a los 20.
5. Pedidos por teléfono y de la app en el mismo lugar, con el mismo 10% y el mismo corte.
6. Clave por WhatsApp para quien no tiene la app. Uber Direct tiene algo parecido, por SMS [U12].

**Parecía exclusivo y no lo es:** que el repartidor pague en la tienda y cobre al cliente (DiDi), enviar pedidos de teléfono (Uber Direct), la clave de entrega, el cierre automático de la tienda y el corte de domingo a martes (DiDi).

Sin confirmar: si alguna de las tres da servicio en Atliaca. Se revisa poniendo una dirección de ahí en cada app.

## 7. Qué agregar primero (propuesta, sin aprobar)

1. Opciones por producto, con precio. Hecho el 12 de diciembre de 2026.
2. Un botón para que el repartidor abra la ruta en Google Maps. Hecho el 13 de diciembre de 2026. Que el cliente pueda llamarle: descartado el 13 de diciembre de 2026.
3. Que el cliente reporte un problema desde el pedido, con foto. Hecho el 12 de diciembre de 2026.
4. Calificaciones. Hecho el 12 de diciembre de 2026.
5. Volver a pedir (hecho el 12 de diciembre de 2026), y pausar la tienda por un rato (hecho el 13 de diciembre de 2026).

Funciones del negocio, hechas el 13 de diciembre de 2026: las 11 de [plan-negocio.md](plan-negocio.md). Reparto con personal propio: por ahora no.

Funciones del repartidor, hechas el 13 de diciembre de 2026: las 13 de [plan-repartidor.md](plan-repartidor.md). Auto, niveles y pago anticipado: no.

Funciones de dinero, hechas el 13 de diciembre de 2026: las 6 de [plan-dinero.md](plan-dinero.md). Cuota variable, envío según la demanda y planes de comisión: no.

Validaciones, favoritos, existencias y eliminar la cuenta, hechas el 13 de diciembre de 2026: las 13 de [plan-validaciones.md](plan-validaciones.md).

Cupones: hecho el 13 de diciembre de 2026. Programar para el mismo día: hecho el 13 de diciembre de 2026. Recoger en el local y que lo reciba otra persona, solo con tarjeta: hecho el 13 de diciembre de 2026. Cancelar con cargo después de aceptado, y buscar con errores al escribir: hecho el 13 de diciembre de 2026. Por ahora no: pedidos grupales, dos tiendas con un solo envío, anuncios, niveles ni IA. Mandados y membresías siguen descartados.

También se decidió no agregar, el 13 de diciembre de 2026: dejar en la puerta, llamar al repartidor, reseñas públicas, programar para otros días, envío gratis pagado por el negocio y cuentas de menores.

## Fuentes

Uber:
- U1: https://apps.apple.com/MX/app/id1058959277
- U2: https://www.uber.com/mx/en/drive/delivery/cash-delivery/
- U3: https://merchants.ubereats.com/mx/en/services/uber-direct (precio de 2023: https://www.uber.com/mx/es/newsroom/uber-direct)
- U4: https://merchants.ubereats.com/mx/en/pricing
- U5 (2022): https://www.uber.com/mx/es/newsroom/pedidos-grupales-uber-eats
- U6 (2025): https://www.uber.com/es-MX/newsroom/uber-eats-5-nuevas-soluciones-en-mexico
- U7: https://www.uber.com/mx/es/deliver
- U8 (Chile): https://merchants.ubereats.com/cl/en/resources/learning-center/uber-eats-manager/
- U9 (Australia): https://merchants.ubereats.com/au/en/technology/manage-orders/overview/
- U10 (Argentina): https://www.uber.com/ar/es/deliver/basics/making-deliveries/how-to-deliver
- U11 (2018): https://www.yucatan.com.mx/tecnologia/2018/02/02/el-servicio-uber-eats-estrena-chat-interno.html
- U12 (Uber Direct, sin país): https://developer.uber.com/docs/deliveries/guides/pincode
- U13 (sin país): https://help.uber.com/es/h/78c4c326-15ba-4d6a-9fd2-d8724f525477
- U14 (Australia): https://www.uber.com/au/en/blog/automatic-pausing-for-merchants
- U15: https://expansion.mx/tecnologia/2026/10/05/pedir-comida-app-cuotas-servicio-profeco
- U16 (terceros): https://numeroservicioalcliente.com/uber-eats/
- U17: https://www.uber.com/legal/rewards-program/uberpro/mx-es
- U18: https://help.uber.com/en/merchants-and-restaurants/article/uber-eats-manager-marketing-tool-faqs?nodeId=5f18d2e8-8a18-42a5-b100-7ff9b470807d
- U19 (2023): https://www.uber.com/es-MX/newsroom/5-nuevas-soluciones-tecnologicas-de-uber-eats

Rappi:
- R1: https://apps.apple.com/MX/app/id984044296
- R2: https://www.rappi.com.mx/repartidor
- R3: https://merchants.rappi.com/es-mx/que-puedo-hacer-desde-la-partners-app-de-rappi
- R4: https://merchants.rappi.com/es-mx/recursos/administra-tu-restaurante
- R5: https://merchants.rappi.com/es-mx/recursos/pagos
- R6: https://merchants.rappi.com/es-mx/por-que-se-generan-las-ordenes-canceladas-y-cuales-son-los-tipos-de-rechazo-en-rappi
- R7: https://merchants.rappi.com/es-mx/como-pauso-ordenes-entrantes-en-rappi
- R8: https://merchants.rappi.com/es-mx/recursos/manejo-ordenes
- R9 (terceros, 2025): https://marketing4ecommerce.mx/didi-food-uber-eats-rappi-apps-de-comida-a-domicilio-mexico/
- R10: https://thelogisticsworld.com/logistica-y-distribucion/rappi-turbo-la-aplicacion-de-delivery-promete-entregas-en-menos-de-10-minutos
- R11 (Perú): https://lacamara.pe/?p=2993
- R12 (Perú): https://www.peru-retail.com/rappi-lanza-nueva-opcion-para-hacer-pedidos-grupales-en-peru-asi-funciona/
- R13 (manual de un negocio en Colombia): https://docs.google.com/document/d/14EtEetlbWfW-cdEST_TEzFf4HWdEsrWt/export?format=pdf
- R14: https://ecosistemastartup.com/rappi-lanza-lina-ia-gratis-para-100-000-restaurantes/

DiDi:
- D1: https://apps.apple.com/MX/app/id1434256853
- D2: https://web.didiglobal.com/mx/food/restaurantes/preguntas-frecuentes
- D3: https://web.didiglobal.com/mx/food/repartidores/preguntas-frecuentes/
- D4: https://web.didiglobal.com/mx/food/repartidores/preguntas-frecuentes/codigo-de-verificacion-en-tienda/
- D5: https://web.didiglobal.com/mx/food/repartidores/preguntas-frecuentes/pedidos-en-efectivo/ y https://web.didiglobal.com/mx/food/restaurantes/guias/paso-a-paso-para-habilitar-el-pago-en-efectivo-para-tus-pedidos/ (vistas en el buscador, no abiertas)
- D6: https://web.didiglobal.com/mx/food/restaurantes/guias/aprende-a-revisar-a-detalle-tus-ganancias/
- D7: https://web.didiglobal.com/mx/guias/conoce-la-nueva-funcion-pedidos-para-llevar-de-la-didi-tienda/
- D8: https://web.didiglobal.com/mx/guias/como-funciona-una-orden/
- D9: https://web.didiglobal.com/mx/food/repartidores/requisitos/
- D10: https://web.didiglobal.com/mx/food/repartidores/preguntas-frecuentes/protocolo-de-entrega-de-pedido-al-usuario/
- D11: https://mobiletime.la/noticias/31/08/2026/didi-food-lanza-dimi-su-agente-de-ia-para-restaurantes-en-mexico/
- D12: https://web.didiglobal.com/mx/food/repartidores/preguntas-frecuentes/como-funciona-didi-entrega-para-repartidores/
- D13: https://web.didiglobal.com/mx/food/repartidores/preguntas-frecuentes/evita-acumular-saldo-negativo/ y https://web.didiglobal.com/mx/food/repartidores/preguntas-frecuentes/como-funciona-la-billetera-en-la-aplicacion/
- D14: https://apps.apple.com/mx/app/id1434361480
- D15: https://web.didiglobal.com/mx/food/didi-shop/
- D16 (Colombia): https://web.didiglobal.com/co/restaurantes/aprende-como-manejar-tu-menu.pdf y https://web.didiglobal.com/co/restaurantes/como-cambiar-horarios-aplicacion.pdf
- D17: https://www.cronica.com.mx/tecnologia/2026/09/24/que-es-la-funcion-resenas-de-platillos-de-didi-food-y-cuando-iniciara-en-la-app/
- D18: https://www.didi-food.com/es-MX/entrega-business/home
- D19 (2023): https://web.didiglobal.com/mx/articulos/repartidor-didi
- D20: https://web.didiglobal.com/mx/food/repartidores/soporte/
- D21 (datos de 2023): https://web.didiglobal.com/mx/restaurantes/ganancias.pdf

Membresías:
- M1 (2024): https://expansion.mx/tecnologia/2024/06/14/uber-one-didi-club-o-rappi-pro-que-ofrece
- M2: https://www.xataka.com.mx/comercio-electronico/rappi-pro-gratis-prime-amazon-mexico-esta-regalando-ano-servicio-para-pedir-comida-envios-ilimitados
