-- AlterTable
ALTER TABLE "cortes" ADD COLUMN     "compensaciones" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "compensacionPorcentaje" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "compensacion" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- Escrito a mano: Prisma no genera CHECK.
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_compensacion" CHECK ("compensacionPorcentaje" BETWEEN 0 AND 100);
ALTER TABLE "cortes" ADD CONSTRAINT "cortes_compensaciones" CHECK ("compensaciones" >= 0);
-- Solo la lleva uno de la app que se canceló sin repartidor. Nunca junto con una causa: ahí el negocio ya cobra.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_compensacion" CHECK (
  "compensacion" = 0
  OR ("compensacion" > 0 AND "compensacion" <= "montoComida" AND "origen" = 'APP' AND "estado" = 'CANCELADO' AND "repartidorId" IS NULL
      AND NOT "porResolver" AND "causaCancelacion" IS NULL)
);
