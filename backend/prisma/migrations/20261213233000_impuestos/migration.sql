-- AlterTable
ALTER TABLE "cortes" ADD COLUMN     "iva" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "retencionIsr" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "retencionIva" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "facturas" ADD COLUMN     "iva" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "cobrarIvaComision" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ivaPorcentaje" DECIMAL(5,2) NOT NULL DEFAULT 16,
ADD COLUMN     "retencionIsrConRfc" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "retencionIsrSinRfc" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "retencionIvaConRfc" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "retencionIvaSinRfc" DECIMAL(5,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "restaurantes" ADD COLUMN     "preciosConIva" BOOLEAN NOT NULL DEFAULT true;

-- Escrito a mano: Prisma no genera CHECK.
-- ISR más IVA nunca pasan de la venta: no se retiene dinero que Pedimo no cobró.
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_impuestos" CHECK (
  "ivaPorcentaje" BETWEEN 0 AND 100 AND "retencionIsrConRfc" >= 0 AND "retencionIvaConRfc" >= 0 AND "retencionIsrSinRfc" >= 0 AND "retencionIvaSinRfc" >= 0
  AND "retencionIsrConRfc" + "retencionIvaConRfc" <= 100 AND "retencionIsrSinRfc" + "retencionIvaSinRfc" <= 100
);
ALTER TABLE "cortes" ADD CONSTRAINT "cortes_impuestos" CHECK ("iva" >= 0 AND "retencionIsr" >= 0 AND "retencionIva" >= 0);
