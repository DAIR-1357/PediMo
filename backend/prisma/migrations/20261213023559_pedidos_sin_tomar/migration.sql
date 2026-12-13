-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "minutosSinRepartidor" INTEGER NOT NULL DEFAULT 20;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "avisoRepartidorEn" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "restaurantes" ADD COLUMN     "cerradoSinRespuestaEn" TIMESTAMP(3);
