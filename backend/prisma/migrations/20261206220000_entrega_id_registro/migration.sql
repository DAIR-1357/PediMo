-- AlterTable
ALTER TABLE "entregas_efectivo" ADD COLUMN "idRegistro" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "entregas_efectivo_idRegistro_key" ON "entregas_efectivo"("idRegistro");
