# Pedimo

Reparto a domicilio para pueblos (Atliaca): comida y cualquier otro negocio.
En pantallas y mensajes se dice "negocio"; en código, tablas y rutas se llama `restaurante`.
Fuente de verdad: docs/Pedimo_Requerimientos.docx. Consulta solo la sección necesaria.

## Stack y comandos

- Backend: Node.js, Express, Prisma 6 (prisma-client-js), PostgreSQL 16. Carpeta: backend/
- Frontend: React + Vite (PWA). Carpeta: frontend/
- Pruebas backend: cd backend && npm test
- Servidor: cd backend && npm run dev

## Reglas de negocio

- Repartidor paga la comida al restaurante y cobra al cliente el total al entregar.
- Comisión del negocio, de cualquier giro: 10% del monto de los productos, se paga en corte semanal (domingo, plazo martes).
- Comisión de envío de la plataforma: 10% de la tarifa. Repartidor recibe 90%, mínimo $15.
- Pedido de la app: suma una cuota de servicio fija para Pedimo ($5, se cambia en Reglas) y una propina opcional, completa para el repartidor. Los que registra el negocio no llevan ninguna.
- Pedido mínimo: lo fija cada negocio en Tienda. Solo cuenta productos, a su precio sin descuento, y solo aplica en la app.
- Promociones: las crea y las paga el negocio, de 5 a 70%, solo en la app. No se acumulan: gana la mayor. La comisión se calcula sobre el precio con descuento.
- Máximo 2 pedidos simultáneos por repartidor, sin rebasar su capital ($500 por defecto). Tarjeta y pago anticipado no usan capital.
- Pedido que nadie acepta: si el negocio no responde en 10 minutos se rechaza, y con 2 seguidos se cierra su tienda en la app. Si ningún repartidor lo toma, se avisa a los 5 minutos y, si es de la app, se cancela sin costo a los 20. No se asigna a la fuerza. Los 10 y los 20 se cambian en Reglas.
- Cliente nuevo de la app (menos de 2 pedidos entregados): máximo $300 en productos en efectivo y un pedido en efectivo a la vez. Se configura en el panel, en Reglas.
- Cliente de la app que no paga en efectivo: queda bloqueado hasta que el administrador lo desbloquea.
- Repartidor: 18 años cumplidos. En motocicleta, licencia y seguro vigentes; en bicicleta no se piden.

## Reglas técnicas

- Dinero en centavos enteros o Decimal. Nunca floats para montos.
- Lógica de cálculo en backend/src/calculos/, funciones puras.
- Cambios de esquema con migración: npx prisma migrate dev --name <nombre>.
- No ejecutar prisma migrate reset ni borrar datos sin confirmación.
- Nunca leer ni mostrar .env ni contraseñas.
- Antes de terminar: npm test y npm run dev sin errores.

## Lectura económica

- No leas docs/ completo. Busca la sección con grep.
- No leas archivos generados ni dependencias.

## Idioma

- Mensajes, comentarios y nombres de negocio en español. Código técnico en inglés cuando sea habitual.
