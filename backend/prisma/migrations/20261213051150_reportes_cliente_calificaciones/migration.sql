-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CategoriaReporte" ADD VALUE 'FALTA_PRODUCTO';
ALTER TYPE "CategoriaReporte" ADD VALUE 'LLEGO_MAL';
ALTER TYPE "CategoriaReporte" ADD VALUE 'NO_LLEGO';

-- AlterEnum
ALTER TYPE "TipoFoto" ADD VALUE 'REPORTE';

-- AlterTable
ALTER TABLE "fotos" ADD COLUMN     "reporteId" INTEGER;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "entregadoEn" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "reportes_soporte" ADD COLUMN     "clienteId" INTEGER;

-- CreateTable
CREATE TABLE "calificaciones" (
    "id" SERIAL NOT NULL,
    "pedidoId" INTEGER NOT NULL,
    "restauranteId" INTEGER NOT NULL,
    "repartidorId" INTEGER,
    "negocio" INTEGER NOT NULL,
    "entrega" INTEGER,
    "comentario" TEXT,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "calificaciones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "calificaciones_pedidoId_key" ON "calificaciones"("pedidoId");

-- CreateIndex
CREATE INDEX "calificaciones_restauranteId_idx" ON "calificaciones"("restauranteId");

-- CreateIndex
CREATE INDEX "calificaciones_repartidorId_idx" ON "calificaciones"("repartidorId");

-- CreateIndex
CREATE INDEX "fotos_reporteId_idx" ON "fotos"("reporteId");

-- CreateIndex
CREATE INDEX "reportes_soporte_clienteId_idx" ON "reportes_soporte"("clienteId");

-- AddForeignKey
ALTER TABLE "calificaciones" ADD CONSTRAINT "calificaciones_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calificaciones" ADD CONSTRAINT "calificaciones_restauranteId_fkey" FOREIGN KEY ("restauranteId") REFERENCES "restaurantes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calificaciones" ADD CONSTRAINT "calificaciones_repartidorId_fkey" FOREIGN KEY ("repartidorId") REFERENCES "repartidores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_reporteId_fkey" FOREIGN KEY ("reporteId") REFERENCES "reportes_soporte"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reportes_soporte" ADD CONSTRAINT "reportes_soporte_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Agregado a mano (Prisma no genera CHECK): el cliente también puede ser dueño de un reporte, y un reporte, de sus fotos.
ALTER TABLE "reportes_soporte" DROP CONSTRAINT "reportes_soporte_un_dueno";
ALTER TABLE "reportes_soporte" ADD CONSTRAINT "reportes_soporte_un_dueno" CHECK (num_nonnulls("repartidorId", "restauranteId", "clienteId") = 1);
ALTER TABLE "fotos" DROP CONSTRAINT "fotos_un_dueno";
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_un_dueno" CHECK (num_nonnulls("solicitudId", "repartidorId", "restauranteId", "reporteId") = 1);

ALTER TABLE "calificaciones" ADD CONSTRAINT "calificaciones_estrellas" CHECK ("negocio" BETWEEN 1 AND 5 AND ("entrega" IS NULL OR "entrega" BETWEEN 1 AND 5));
