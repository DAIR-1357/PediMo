-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "idRegistro" TEXT,
ADD COLUMN     "pagadoAnticipado" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "pedidos_idRegistro_key" ON "pedidos"("idRegistro");

