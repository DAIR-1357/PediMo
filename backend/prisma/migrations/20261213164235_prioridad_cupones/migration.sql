-- CreateEnum
CREATE TYPE "TipoCupon" AS ENUM ('MONTO', 'ENVIO_GRATIS');

-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "cargoPrioridad" DECIMAL(10,2) NOT NULL DEFAULT 10;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "cargoPrioridad" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "cuponId" INTEGER,
ADD COLUMN     "descuentoCupon" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "cupones" (
    "id" SERIAL NOT NULL,
    "codigo" TEXT NOT NULL,
    "tipo" "TipoCupon" NOT NULL,
    "monto" DECIMAL(10,2),
    "minimoProductos" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "inicio" DATE NOT NULL,
    "fin" DATE NOT NULL,
    "usosTotales" INTEGER NOT NULL,
    "usosPorCliente" INTEGER NOT NULL DEFAULT 1,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cupones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "cupones_codigo_key" ON "cupones"("codigo");

-- CreateIndex
CREATE INDEX "pedidos_cuponId_idx" ON "pedidos"("cuponId");

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cuponId_fkey" FOREIGN KEY ("cuponId") REFERENCES "cupones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Escrito a mano: Prisma no genera CHECK.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_prioridad_cupon_app" CHECK (
  "cargoPrioridad" >= 0 AND "descuentoCupon" >= 0 AND "descuentoCupon" <= "montoComida" + "tarifaCliente"
  AND ("cuponId" IS NULL) = ("descuentoCupon" = 0)
  AND ("origen" = 'APP' OR ("cargoPrioridad" = 0 AND "cuponId" IS NULL))
);
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_cargo_prioridad" CHECK ("cargoPrioridad" >= 0);
ALTER TABLE "cupones" ADD CONSTRAINT "cupones_validos" CHECK (
  ("tipo" = 'MONTO') = ("monto" IS NOT NULL) AND ("monto" IS NULL OR "monto" > 0)
  AND "minimoProductos" >= 0 AND "fin" >= "inicio" AND "usosTotales" > 0 AND "usosPorCliente" > 0
);
