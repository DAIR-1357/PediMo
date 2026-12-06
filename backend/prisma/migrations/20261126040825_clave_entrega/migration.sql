-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "claveBloqueada" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "intentosClave" INTEGER NOT NULL DEFAULT 0;
