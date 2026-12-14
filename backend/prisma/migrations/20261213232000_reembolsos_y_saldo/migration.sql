-- CreateEnum
CREATE TYPE "ResponsableReembolso" AS ENUM ('NEGOCIO', 'REPARTIDOR', 'PEDIMO');

-- AlterTable
ALTER TABLE "cortes" ADD COLUMN     "cargos" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "saldoUsado" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "reembolsos" (
    "id" SERIAL NOT NULL,
    "reporteId" INTEGER NOT NULL,
    "pedidoId" INTEGER NOT NULL,
    "clienteId" INTEGER NOT NULL,
    "responsable" "ResponsableReembolso" NOT NULL,
    "monto" DECIMAL(10,2) NOT NULL,
    "montoTarjeta" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "montoSaldo" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "corteId" INTEGER,
    "dia" DATE NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL,
    "hechoEn" TIMESTAMP(3),

    CONSTRAINT "reembolsos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reembolsos_reporteId_key" ON "reembolsos"("reporteId");

-- CreateIndex
CREATE INDEX "reembolsos_pedidoId_idx" ON "reembolsos"("pedidoId");

-- CreateIndex
CREATE INDEX "reembolsos_clienteId_idx" ON "reembolsos"("clienteId");

-- CreateIndex
CREATE INDEX "reembolsos_corteId_idx" ON "reembolsos"("corteId");

-- AddForeignKey
ALTER TABLE "reembolsos" ADD CONSTRAINT "reembolsos_reporteId_fkey" FOREIGN KEY ("reporteId") REFERENCES "reportes_soporte"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reembolsos" ADD CONSTRAINT "reembolsos_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reembolsos" ADD CONSTRAINT "reembolsos_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reembolsos" ADD CONSTRAINT "reembolsos_corteId_fkey" FOREIGN KEY ("corteId") REFERENCES "cortes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Escrito a mano: Prisma no genera CHECK.
ALTER TABLE "reembolsos" ADD CONSTRAINT "reembolsos_montos" CHECK (
  "monto" > 0 AND "montoTarjeta" >= 0 AND "montoSaldo" >= 0 AND "monto" = "montoTarjeta" + "montoSaldo"
  AND ("montoTarjeta" > 0 OR "hechoEn" IS NOT NULL)
);
ALTER TABLE "reembolsos" ADD CONSTRAINT "reembolsos_corte_del_negocio" CHECK ("corteId" IS NULL OR "responsable" = 'NEGOCIO');
ALTER TABLE "cortes" ADD CONSTRAINT "cortes_cargos" CHECK ("cargos" >= 0);
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_saldo_usado" CHECK (
  "saldoUsado" >= 0
  AND "saldoUsado" <= "montoComida" + "tarifaCliente" + "cuotaServicio" + "propina" + "cargoPrioridad" - "descuentoCupon"
  AND ("saldoUsado" = 0 OR "origen" = 'APP')
);
