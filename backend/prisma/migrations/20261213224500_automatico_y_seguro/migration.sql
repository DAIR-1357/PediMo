-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "confirmarAntesDe" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "repartidores" ADD COLUMN     "aceptaAutomatico" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ultimaAsignacionEn" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "informacion_seguro" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "aseguradora" TEXT NOT NULL,
    "poliza" TEXT NOT NULL,
    "telefono" TEXT NOT NULL,
    "venceEn" DATE NOT NULL,
    "pasos" TEXT NOT NULL,
    "actualizadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "informacion_seguro_pkey" PRIMARY KEY ("id")
);

-- Reglas que Prisma no expresa.
ALTER TABLE "informacion_seguro" ADD CONSTRAINT "informacion_seguro_una_fila" CHECK ("id" = 1);
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_confirmar_asignado" CHECK ("confirmarAntesDe" IS NULL OR "estado" = 'ASIGNADO');
