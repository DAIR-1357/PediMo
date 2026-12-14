-- AlterTable
ALTER TABLE "repartidores" ADD COLUMN     "topeDeuda" DECIMAL(10,2);

-- Escrito a mano: Prisma no genera CHECK.
ALTER TABLE "repartidores" ADD CONSTRAINT "repartidores_tope_deuda" CHECK ("topeDeuda" IS NULL OR "topeDeuda" >= 0);
