-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "codigoRecogida" TEXT;

-- Escrito a mano: Prisma no genera CHECK. El negocio también puede avisar que está listo un pedido a domicilio.
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_recoger";
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_recoger" CHECK (
  "tipoEntrega" = 'ENVIO'
  OR ("tipoEntrega" = 'RECOGER' AND "origen" = 'APP' AND "metodoPago" = 'TARJETA' AND "repartidorId" IS NULL AND "programadoPara" IS NULL
    AND "tarifaCliente" = 0 AND "pagoRepartidor" = 0 AND "comisionEnvio" = 0 AND "propina" = 0 AND "cargoPrioridad" = 0
    AND "causaCancelacion" IS DISTINCT FROM 'REPARTIDOR')
);
