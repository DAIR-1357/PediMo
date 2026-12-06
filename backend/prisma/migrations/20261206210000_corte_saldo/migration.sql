-- AlterTable
ALTER TABLE "cortes" ADD COLUMN "saldoAnterior" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "pedidos_corteId_idx" ON "pedidos"("corteId");
