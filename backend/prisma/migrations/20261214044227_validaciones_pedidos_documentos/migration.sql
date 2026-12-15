-- CreateEnum
CREATE TYPE "TipoRevision" AS ENUM ('LICENCIA', 'SEGURO');

-- CreateEnum
CREATE TYPE "EstadoRevision" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA');

-- AlterTable
ALTER TABLE "clientes" ADD COLUMN     "motivoBloqueo" TEXT;

-- AlterTable
ALTER TABLE "fotos" ADD COLUMN     "revisionId" INTEGER;

-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "minutosSinEntregar" INTEGER NOT NULL DEFAULT 60,
ADD COLUMN     "minutosSinRecoger" INTEGER NOT NULL DEFAULT 30;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "asignadoEn" TIMESTAMP(3),
ADD COLUMN     "atoradoEn" TIMESTAMP(3),
ADD COLUMN     "recogidoEn" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "repartidores" ADD COLUMN     "licenciaAvisadaEn" DATE,
ADD COLUMN     "seguroAvisadoEn" DATE;

-- CreateTable
CREATE TABLE "revisiones_repartidor" (
    "id" SERIAL NOT NULL,
    "idRegistro" TEXT NOT NULL,
    "repartidorId" INTEGER NOT NULL,
    "tipo" "TipoRevision" NOT NULL,
    "venceEn" DATE,
    "estado" "EstadoRevision" NOT NULL DEFAULT 'PENDIENTE',
    "motivoRechazo" TEXT,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resueltaEn" TIMESTAMP(3),

    CONSTRAINT "revisiones_repartidor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "revisiones_repartidor_idRegistro_key" ON "revisiones_repartidor"("idRegistro");

-- CreateIndex
CREATE INDEX "revisiones_repartidor_repartidorId_estado_idx" ON "revisiones_repartidor"("repartidorId", "estado");

-- CreateIndex
CREATE INDEX "revisiones_repartidor_estado_idx" ON "revisiones_repartidor"("estado");

-- CreateIndex
CREATE INDEX "fotos_revisionId_idx" ON "fotos"("revisionId");

-- AddForeignKey
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_revisionId_fkey" FOREIGN KEY ("revisionId") REFERENCES "revisiones_repartidor"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "revisiones_repartidor" ADD CONSTRAINT "revisiones_repartidor_repartidorId_fkey" FOREIGN KEY ("repartidorId") REFERENCES "repartidores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Escrito a mano: Prisma no genera CHECK.
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_pedido_atorado" CHECK ("minutosSinRecoger" > 0 AND "minutosSinEntregar" > 0);
ALTER TABLE "fotos" DROP CONSTRAINT "fotos_un_dueno";
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_un_dueno" CHECK (num_nonnulls("solicitudId", "repartidorId", "restauranteId", "reporteId", "depositoId", "revisionId") = 1);
-- Una por revisar de cada documento: un doble toque no manda dos.
CREATE UNIQUE INDEX "revisiones_repartidor_una_pendiente" ON "revisiones_repartidor"("repartidorId", "tipo") WHERE "estado" = 'PENDIENTE';

-- Los que van en camino al aplicar esta migración: se cuentan desde su último cambio.
UPDATE "pedidos" SET "asignadoEn" = "actualizadoEn" WHERE "estado" IN ('ASIGNADO', 'RECOGIDO');
UPDATE "pedidos" SET "recogidoEn" = "actualizadoEn" WHERE "estado" = 'RECOGIDO';
