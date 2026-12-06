-- CreateEnum
CREATE TYPE "ResultadoCambio" AS ENUM ('APLICADO', 'RECHAZADO');

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "motivoCancelacion" TEXT;

-- CreateTable
CREATE TABLE "cambios_sincronizados" (
    "id" SERIAL NOT NULL,
    "idCambio" TEXT NOT NULL,
    "pedidoId" INTEGER NOT NULL,
    "repartidorId" INTEGER NOT NULL,
    "estadoAnterior" "EstadoPedido" NOT NULL,
    "estadoNuevo" "EstadoPedido" NOT NULL,
    "resultado" "ResultadoCambio" NOT NULL,
    "creadoEnCliente" TIMESTAMP(3) NOT NULL,
    "recibidoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cambios_sincronizados_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cambios_sincronizados_idCambio_key" ON "cambios_sincronizados"("idCambio");

-- CreateIndex
CREATE INDEX "cambios_sincronizados_pedidoId_idx" ON "cambios_sincronizados"("pedidoId");

-- AddForeignKey
ALTER TABLE "cambios_sincronizados" ADD CONSTRAINT "cambios_sincronizados_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cambios_sincronizados" ADD CONSTRAINT "cambios_sincronizados_repartidorId_fkey" FOREIGN KEY ("repartidorId") REFERENCES "repartidores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
