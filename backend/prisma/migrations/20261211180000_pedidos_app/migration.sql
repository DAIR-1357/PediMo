-- CreateEnum
CREATE TYPE "OrigenPedido" AS ENUM ('NEGOCIO', 'APP');

-- CreateEnum
CREATE TYPE "MetodoPago" AS ENUM ('EFECTIVO', 'TARJETA');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "EstadoPedido" ADD VALUE 'PAGO_PENDIENTE';
ALTER TYPE "EstadoPedido" ADD VALUE 'POR_CONFIRMAR';
ALTER TYPE "EstadoPedido" ADD VALUE 'RECHAZADO';

-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "factorRuta" DECIMAL(3,2) NOT NULL DEFAULT 1.30,
ADD COLUMN     "minutosRespuestaNegocio" INTEGER NOT NULL DEFAULT 10;

-- AlterTable
ALTER TABLE "pedido_productos" ADD COLUMN     "notas" TEXT;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "aceptadoEn" TIMESTAMP(3),
ADD COLUMN     "clienteId" INTEGER,
ADD COLUMN     "destinoLatitud" DECIMAL(9,6),
ADD COLUMN     "destinoLongitud" DECIMAL(9,6),
ADD COLUMN     "listoEstimado" TIMESTAMP(3),
ADD COLUMN     "metodoPago" "MetodoPago" NOT NULL DEFAULT 'EFECTIVO',
ADD COLUMN     "motivoRechazo" TEXT,
ADD COLUMN     "notas" TEXT,
ADD COLUMN     "origen" "OrigenPedido" NOT NULL DEFAULT 'NEGOCIO';

-- CreateIndex
CREATE INDEX "pedidos_clienteId_creadoEn_idx" ON "pedidos"("clienteId", "creadoEn");

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Agregado a mano: los pedidos de la app tienen cliente, destino en el mapa y nunca pago anticipado
-- (con tarjeta se usa metodoPago); los del negocio no tienen cliente.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cliente_segun_origen" CHECK (
  ("origen" = 'APP') = ("clienteId" IS NOT NULL)
  AND ("origen" = 'NEGOCIO' OR ("destinoLatitud" IS NOT NULL AND "destinoLongitud" IS NOT NULL AND NOT "pagadoAnticipado"))
);
-- Con tarjeta solo desde la app.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_tarjeta_solo_app" CHECK ("metodoPago" = 'EFECTIVO' OR "origen" = 'APP');
