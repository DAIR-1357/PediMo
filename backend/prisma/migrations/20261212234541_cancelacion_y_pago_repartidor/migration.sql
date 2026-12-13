-- CreateEnum
CREATE TYPE "CausaCancelacion" AS ENUM ('CLIENTE', 'REPARTIDOR', 'SIN_RESPONSABLE');

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "causaCancelacion" "CausaCancelacion",
ADD COLUMN     "porResolver" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "pagos_repartidores" (
    "id" SERIAL NOT NULL,
    "repartidorId" INTEGER NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "monto" DECIMAL(10,2) NOT NULL,
    "comprobante" TEXT NOT NULL,
    "idRegistro" TEXT NOT NULL,

    CONSTRAINT "pagos_repartidores_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pagos_repartidores_idRegistro_key" ON "pagos_repartidores"("idRegistro");

-- CreateIndex
CREATE INDEX "pagos_repartidores_repartidorId_fecha_idx" ON "pagos_repartidores"("repartidorId", "fecha");

-- AddForeignKey
ALTER TABLE "pagos_repartidores" ADD CONSTRAINT "pagos_repartidores_repartidorId_fkey" FOREIGN KEY ("repartidorId") REFERENCES "repartidores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Solo se resuelve un pedido con tarjeta que se canceló, y elegir la causa lo deja resuelto.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cancelacion_tarjeta" CHECK (
  (NOT "porResolver" AND "causaCancelacion" IS NULL)
  OR ("estado" = 'CANCELADO' AND "metodoPago" = 'TARJETA' AND "repartidorId" IS NOT NULL AND "porResolver" = ("causaCancelacion" IS NULL))
);
ALTER TABLE "pagos_repartidores" ADD CONSTRAINT "pagos_repartidores_monto_positivo" CHECK ("monto" > 0);
