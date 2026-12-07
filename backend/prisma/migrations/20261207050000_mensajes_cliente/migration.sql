-- CreateEnum
CREATE TYPE "TipoMensaje" AS ENUM ('REGISTRO', 'REPARTIDOR');

-- CreateEnum
CREATE TYPE "EstadoMensaje" AS ENUM ('PENDIENTE', 'ENVIADO', 'ENTREGADO', 'FALLIDO');

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "tokenCliente" TEXT;

-- CreateTable
CREATE TABLE "mensajes_cliente" (
    "id" SERIAL NOT NULL,
    "pedidoId" INTEGER NOT NULL,
    "tipo" "TipoMensaje" NOT NULL,
    "estado" "EstadoMensaje" NOT NULL DEFAULT 'PENDIENTE',
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "proximoIntento" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idMeta" TEXT,
    "error" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mensajes_cliente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mensajes_cliente_idMeta_key" ON "mensajes_cliente"("idMeta");

-- CreateIndex
CREATE INDEX "mensajes_cliente_pedidoId_idx" ON "mensajes_cliente"("pedidoId");

-- CreateIndex
CREATE INDEX "mensajes_cliente_estado_proximoIntento_idx" ON "mensajes_cliente"("estado", "proximoIntento");

-- CreateIndex
CREATE UNIQUE INDEX "pedidos_tokenCliente_key" ON "pedidos"("tokenCliente");

-- AddForeignKey
ALTER TABLE "mensajes_cliente" ADD CONSTRAINT "mensajes_cliente_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
