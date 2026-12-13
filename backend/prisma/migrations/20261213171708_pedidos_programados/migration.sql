-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "ofrecidoEn" TIMESTAMP(3),
ADD COLUMN     "programadoPara" TIMESTAMP(3);

-- Escrito a mano: Prisma no genera CHECK.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_programados_app" CHECK (
  ("programadoPara" IS NULL OR "origen" = 'APP') AND ("ofrecidoEn" IS NULL OR "programadoPara" IS NOT NULL)
);
