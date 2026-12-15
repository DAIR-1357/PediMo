-- CreateEnum
CREATE TYPE "MotivoContacto" AS ENUM ('DUDA', 'NEGOCIO', 'REPARTIDOR', 'OTRO');

-- CreateTable
CREATE TABLE "mensajes_contacto" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "telefono" TEXT,
    "correo" TEXT,
    "motivo" "MotivoContacto" NOT NULL,
    "mensaje" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atendidoEn" TIMESTAMP(3),

    CONSTRAINT "mensajes_contacto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mensajes_contacto_atendidoEn_idx" ON "mensajes_contacto"("atendidoEn");
