-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "pedidosParaConfianza" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN     "topeEfectivoNuevo" DECIMAL(10,2) NOT NULL DEFAULT 300;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "impago" BOOLEAN NOT NULL DEFAULT false;

-- Solo hay impago si el repartidor cancela un pedido que iba a cobrar en efectivo.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_impago_efectivo" CHECK (
  NOT "impago" OR ("estado" = 'CANCELADO' AND "metodoPago" = 'EFECTIVO' AND "repartidorId" IS NOT NULL)
);
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_cliente_nuevo" CHECK ("pedidosParaConfianza" >= 0 AND "topeEfectivoNuevo" >= 0);
