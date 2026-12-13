-- AlterEnum
ALTER TYPE "RolAcceso" ADD VALUE 'SOLICITANTE';

-- AlterTable
ALTER TABLE "solicitudes" ADD COLUMN     "credencialId" INTEGER;

-- CreateTable
CREATE TABLE "verificaciones_telefono" (
    "id" SERIAL NOT NULL,
    "telefono" TEXT NOT NULL,
    "codigoHash" TEXT NOT NULL,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "venceEn" TIMESTAMP(3) NOT NULL,
    "registroHash" TEXT,
    "registroVence" TIMESTAMP(3),

    CONSTRAINT "verificaciones_telefono_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "verificaciones_telefono_registroHash_key" ON "verificaciones_telefono"("registroHash");

-- CreateIndex
CREATE INDEX "verificaciones_telefono_telefono_creadaEn_idx" ON "verificaciones_telefono"("telefono", "creadaEn");

-- CreateIndex
CREATE INDEX "verificaciones_telefono_creadaEn_idx" ON "verificaciones_telefono"("creadaEn");

-- CreateIndex
CREATE INDEX "solicitudes_credencialId_idx" ON "solicitudes"("credencialId");

-- AddForeignKey
ALTER TABLE "solicitudes" ADD CONSTRAINT "solicitudes_credencialId_fkey" FOREIGN KEY ("credencialId") REFERENCES "credenciales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
