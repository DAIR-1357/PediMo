-- CreateEnum
CREATE TYPE "AutorChat" AS ENUM ('CLIENTE', 'REPARTIDOR');

-- CreateTable
CREATE TABLE "mensajes_chat" (
    "id" SERIAL NOT NULL,
    "idRegistro" TEXT NOT NULL,
    "pedidoId" INTEGER NOT NULL,
    "repartidorId" INTEGER NOT NULL,
    "autor" "AutorChat" NOT NULL,
    "texto" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leidoEn" TIMESTAMP(3),

    CONSTRAINT "mensajes_chat_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mensajes_chat_idRegistro_key" ON "mensajes_chat"("idRegistro");

-- CreateIndex
CREATE INDEX "mensajes_chat_pedidoId_repartidorId_id_idx" ON "mensajes_chat"("pedidoId", "repartidorId", "id");

-- CreateIndex
CREATE INDEX "mensajes_chat_repartidorId_idx" ON "mensajes_chat"("repartidorId");

-- CreateIndex
CREATE INDEX "mensajes_chat_creadoEn_idx" ON "mensajes_chat"("creadoEn");

-- AddForeignKey
ALTER TABLE "mensajes_chat" ADD CONSTRAINT "mensajes_chat_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mensajes_chat" ADD CONSTRAINT "mensajes_chat_repartidorId_fkey" FOREIGN KEY ("repartidorId") REFERENCES "repartidores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Escrito a mano: Prisma no genera CHECK.
ALTER TABLE "mensajes_chat" ADD CONSTRAINT "mensajes_chat_texto" CHECK (char_length("texto") BETWEEN 1 AND 500);
