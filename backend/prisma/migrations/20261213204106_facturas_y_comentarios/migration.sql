-- CreateEnum
CREATE TYPE "EstadoFactura" AS ENUM ('SOLICITADA', 'LISTA');

-- AlterTable
ALTER TABLE "calificaciones" ADD COLUMN     "comentarioVisible" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "datos_fiscales" (
    "restauranteId" INTEGER NOT NULL,
    "rfc" TEXT NOT NULL,
    "razonSocial" TEXT NOT NULL,
    "regimen" TEXT NOT NULL,
    "codigoPostal" TEXT NOT NULL,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "datos_fiscales_pkey" PRIMARY KEY ("restauranteId")
);

-- CreateTable
CREATE TABLE "facturas" (
    "id" UUID NOT NULL,
    "restauranteId" INTEGER NOT NULL,
    "corteId" INTEGER NOT NULL,
    "estado" "EstadoFactura" NOT NULL DEFAULT 'SOLICITADA',
    "monto" DECIMAL(10,2) NOT NULL,
    "rfc" TEXT NOT NULL,
    "razonSocial" TEXT NOT NULL,
    "regimen" TEXT NOT NULL,
    "codigoPostal" TEXT NOT NULL,
    "solicitadaEn" TIMESTAMP(3) NOT NULL,
    "pdf" BYTEA,
    "xml" BYTEA,
    "listaEn" TIMESTAMP(3),

    CONSTRAINT "facturas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "facturas_corteId_key" ON "facturas"("corteId");

-- CreateIndex
CREATE INDEX "facturas_restauranteId_idx" ON "facturas"("restauranteId");

-- CreateIndex
CREATE INDEX "facturas_estado_idx" ON "facturas"("estado");

-- AddForeignKey
ALTER TABLE "datos_fiscales" ADD CONSTRAINT "datos_fiscales_restauranteId_fkey" FOREIGN KEY ("restauranteId") REFERENCES "restaurantes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_restauranteId_fkey" FOREIGN KEY ("restauranteId") REFERENCES "restaurantes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_corteId_fkey" FOREIGN KEY ("corteId") REFERENCES "cortes"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Escrito a mano: Prisma no genera CHECK. Una factura lista tiene sus dos archivos, y una pendiente ninguno.
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_archivos_segun_estado" CHECK (
  ("estado"::text = 'LISTA') = ("pdf" IS NOT NULL)
  AND ("estado"::text = 'LISTA') = ("xml" IS NOT NULL)
  AND ("estado"::text = 'LISTA') = ("listaEn" IS NOT NULL)
);
ALTER TABLE "facturas" ADD CONSTRAINT "facturas_monto_positivo" CHECK ("monto" > 0);
