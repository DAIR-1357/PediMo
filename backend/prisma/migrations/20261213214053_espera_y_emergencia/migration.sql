-- AlterEnum
ALTER TYPE "CategoriaReporte" ADD VALUE 'EMERGENCIA';

-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "minutosEsperaCliente" INTEGER NOT NULL DEFAULT 10;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "ausente" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "esperaHasta" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "reportes_soporte" ADD COLUMN     "latitud" DECIMAL(9,6),
ADD COLUMN     "longitud" DECIMAL(9,6);

-- Agregado a mano (Prisma no genera CHECK). Solo hay ausencia si un repartidor lo canceló después de esperarlo.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_ausente_esperado" CHECK (
  NOT "ausente" OR ("estado" = 'CANCELADO' AND "repartidorId" IS NOT NULL AND "esperaHasta" IS NOT NULL AND NOT "impago")
);
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_espera_cliente" CHECK ("minutosEsperaCliente" > 0);
ALTER TABLE "reportes_soporte" ADD CONSTRAINT "reportes_soporte_punto" CHECK (("latitud" IS NULL) = ("longitud" IS NULL));
