-- AlterTable
ALTER TABLE "restaurantes" ADD COLUMN     "fechasEspeciales" JSONB,
ADD COLUMN     "pausadoHasta" TIMESTAMP(3);
