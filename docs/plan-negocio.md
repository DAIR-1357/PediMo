# Plan: funciones del negocio

Decidido el 13 de diciembre de 2026 a partir de la tabla 2 de [comparacion-funciones.md](comparacion-funciones.md).

| # | Función | Opción elegida | Estado |
|---|---|---|---|
| 1 | Pausar la tienda | 15, 30 o 60 minutos, o por hoy. Se abre sola | Hecho |
| 2 | Días festivos | Fechas con otro horario o cerradas. Mandan sobre el semanal | Hecho |
| 3 | "Pedido listo" a domicilio | Opcional. Solo avisa al repartidor | Hecho |
| 4 | Repartidor en camino al negocio | Mapa en vivo hasta que recoge | Hecho |
| 5 | Código entre tienda y repartidor | Ambos lo ven y lo comparan. No bloquea | Hecho |
| 6 | Varios usuarios | Dueño y empleado | Hecho |
| 7 | Análisis | Más vendidos, horas, promedio y rechazados, contra la semana anterior | Hecho |
| 8 | Descargar reportes | CSV de pedidos y PDF de cada corte | Hecho |
| 9 | Comentarios de clientes | El negocio los lee sin nombre ni pedido. No responde | Hecho |
| 10 | Imprimir comanda | Botón, ticket de 58 u 80 mm | Hecho |
| 11 | Facturas | Datos fiscales y solicitud por corte. El administrador sube el archivo | Hecho |

**No por ahora:** reparto con personal propio, anuncios pagados y asistente de IA. **Descartado:** envío gratis pagado por el negocio.

## Cómo se hace

**Fase 1. La tienda (1 y 2).** `Restaurante.pausadoHasta` y `Restaurante.fechasEspeciales`. Todo lo decide `backend/src/horario.js`, así que el catálogo, los pedidos programados y los plazos para responder siguen la misma regla. Pantalla Tienda.

**Fase 2. La entrega al repartidor (3, 4 y 5).** Se reutiliza `Pedido.listoEn` y se agrega `Pedido.codigoRecogida`, que cambia con cada repartidor que toma el pedido. El repartidor comparte su ubicación desde que lo toma; antes, solo desde que lo recogía. El cliente la sigue viendo solo en camino. Cambia el aviso de privacidad.

**Fase 3. El equipo (6).** Tabla `Empleado` y rol `EMPLEADO`. El servidor niega al empleado toda ruta que no esté en una lista corta: pedidos, agotados, y abrir, cerrar o pausar. No ve ventas, comisión, cortes, reclamos ni facturas.

**Fase 4. La información (7 a 11).** Cálculos puros en `backend/src/calculos/`. Los archivos se bajan con un enlace que vence en 5 minutos, porque la app de Android no puede guardar archivos ni imprimir por sí misma. Los comentarios escritos antes de este cambio no se muestran: al cliente se le dijo que eran privados.

Cada fase lleva su migración, sus pruebas y sus pantallas.

## Pendiente fuera del código

- Probar en un teléfono Android: descargar, imprimir el ticket con una impresora real y la ubicación del repartidor.
- Con el contador: si la comisión causa IVA y qué régimen debe usar Pedimo. El monto de la solicitud es la comisión cobrada, sin separar impuestos.
- Con el abogado: el aviso de privacidad cambió por la ubicación, los empleados, los comentarios y los datos fiscales.
