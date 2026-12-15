-- AlterEnum
ALTER TYPE "TipoFoto" ADD VALUE 'SELFIE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TipoRevision" ADD VALUE 'ROSTRO';
ALTER TYPE "TipoRevision" ADD VALUE 'SELFIE';

-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "diasSelfie" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ventaAlcohol" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "edadRevisadaEn" TIMESTAMP(3),
ADD COLUMN     "menor" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "requiereEdad" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "productos_menu" ADD COLUMN     "esAlcohol" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "ocultoMotivo" TEXT;

-- AlterTable
ALTER TABLE "repartidores" ADD COLUMN     "selfieEn" TIMESTAMP(3),
ADD COLUMN     "selfieRechazada" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "restaurantes" ADD COLUMN     "aceptaReglasMenuEn" TIMESTAMP(3),
ADD COLUMN     "alcoholAutorizado" BOOLEAN NOT NULL DEFAULT false;

-- Escrito a mano: Prisma no genera CHECK.
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_dias_selfie" CHECK ("diasSelfie" BETWEEN 0 AND 90);
ALTER TABLE "productos_menu" ADD CONSTRAINT "productos_oculto_con_motivo" CHECK ("ocultoMotivo" <> '');
-- La edad solo se revisa en los pedidos que llevan alcohol, y por menor solo se cancela.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_edad" CHECK (
  ("requiereEdad" OR ("edadRevisadaEn" IS NULL AND NOT "menor")) AND (NOT "menor" OR "estado" = 'CANCELADO')
);
