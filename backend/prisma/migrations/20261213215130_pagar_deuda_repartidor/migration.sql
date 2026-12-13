-- CreateEnum
CREATE TYPE "MetodoEntrega" AS ENUM ('EN_PERSONA', 'TRANSFERENCIA', 'DEPOSITO', 'FICHA');

-- CreateEnum
CREATE TYPE "EstadoDeposito" AS ENUM ('PENDIENTE', 'APROBADO', 'RECHAZADO');

-- AlterEnum
ALTER TYPE "TipoFoto" ADD VALUE 'DEPOSITO';

-- AlterTable
ALTER TABLE "entregas_efectivo" ADD COLUMN     "metodo" "MetodoEntrega" NOT NULL DEFAULT 'EN_PERSONA';

-- AlterTable
ALTER TABLE "fotos" ADD COLUMN     "depositoId" INTEGER;

-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "topeDeudaRepartidor" DECIMAL(10,2) NOT NULL DEFAULT 300;

-- CreateTable
CREATE TABLE "datos_deposito" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "titular" TEXT NOT NULL,
    "banco" TEXT NOT NULL,
    "clabe" TEXT,
    "tarjeta" TEXT,
    "actualizadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "datos_deposito_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "depositos_repartidor" (
    "id" SERIAL NOT NULL,
    "repartidorId" INTEGER NOT NULL,
    "idRegistro" TEXT NOT NULL,
    "metodo" "MetodoEntrega" NOT NULL,
    "folio" TEXT NOT NULL,
    "folioVigente" TEXT,
    "montoDeclarado" DECIMAL(10,2) NOT NULL,
    "montoAprobado" DECIMAL(10,2),
    "estado" "EstadoDeposito" NOT NULL DEFAULT 'PENDIENTE',
    "motivoRechazo" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resueltoEn" TIMESTAMP(3),

    CONSTRAINT "depositos_repartidor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cobros_deuda" (
    "id" SERIAL NOT NULL,
    "repartidorId" INTEGER NOT NULL,
    "monto" DECIMAL(10,2) NOT NULL,
    "idPreferencia" TEXT,
    "venceEn" TIMESTAMP(3) NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pagadoEn" TIMESTAMP(3),
    "comisionProcesador" DECIMAL(10,2) NOT NULL DEFAULT 0,

    CONSTRAINT "cobros_deuda_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "depositos_repartidor_idRegistro_key" ON "depositos_repartidor"("idRegistro");

-- CreateIndex
CREATE UNIQUE INDEX "depositos_repartidor_folioVigente_key" ON "depositos_repartidor"("folioVigente");

-- CreateIndex
CREATE INDEX "depositos_repartidor_repartidorId_idx" ON "depositos_repartidor"("repartidorId");

-- CreateIndex
CREATE INDEX "depositos_repartidor_estado_idx" ON "depositos_repartidor"("estado");

-- CreateIndex
CREATE UNIQUE INDEX "cobros_deuda_idPreferencia_key" ON "cobros_deuda"("idPreferencia");

-- CreateIndex
CREATE INDEX "cobros_deuda_repartidorId_idx" ON "cobros_deuda"("repartidorId");

-- CreateIndex
CREATE INDEX "cobros_deuda_pagadoEn_idx" ON "cobros_deuda"("pagadoEn");

-- CreateIndex
CREATE INDEX "fotos_depositoId_idx" ON "fotos"("depositoId");

-- AddForeignKey
ALTER TABLE "depositos_repartidor" ADD CONSTRAINT "depositos_repartidor_repartidorId_fkey" FOREIGN KEY ("repartidorId") REFERENCES "repartidores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cobros_deuda" ADD CONSTRAINT "cobros_deuda_repartidorId_fkey" FOREIGN KEY ("repartidorId") REFERENCES "repartidores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_depositoId_fkey" FOREIGN KEY ("depositoId") REFERENCES "depositos_repartidor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reglas que Prisma no expresa.
ALTER TABLE "datos_deposito" ADD CONSTRAINT "datos_deposito_una_fila" CHECK ("id" = 1);
ALTER TABLE "datos_deposito" ADD CONSTRAINT "datos_deposito_con_cuenta" CHECK ("clabe" IS NOT NULL OR "tarjeta" IS NOT NULL);
ALTER TABLE "depositos_repartidor" ADD CONSTRAINT "depositos_metodo" CHECK ("metodo" IN ('TRANSFERENCIA', 'DEPOSITO'));
ALTER TABLE "depositos_repartidor" ADD CONSTRAINT "depositos_montos" CHECK ("montoDeclarado" > 0 AND ("montoAprobado" IS NULL OR "montoAprobado" > 0));
ALTER TABLE "depositos_repartidor" ADD CONSTRAINT "depositos_aprobado" CHECK (("estado" = 'APROBADO') = ("montoAprobado" IS NOT NULL));
ALTER TABLE "depositos_repartidor" ADD CONSTRAINT "depositos_folio" CHECK (("estado" = 'RECHAZADO') = ("folioVigente" IS NULL));
ALTER TABLE "cobros_deuda" ADD CONSTRAINT "cobros_deuda_monto" CHECK ("monto" > 0 AND "comisionProcesador" >= 0);
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_tope_deuda" CHECK ("topeDeudaRepartidor" >= 0);
ALTER TABLE "fotos" DROP CONSTRAINT "fotos_un_dueno";
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_un_dueno" CHECK (num_nonnulls("solicitudId", "repartidorId", "restauranteId", "reporteId", "depositoId") = 1);
