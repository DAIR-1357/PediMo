-- AlterTable
ALTER TABLE "clientes" ADD COLUMN     "eliminadaEn" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "anonimizadoEn" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "repartidores" ADD COLUMN     "eliminacionSolicitadaEn" TIMESTAMP(3),
ADD COLUMN     "eliminadaEn" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "restaurantes" ADD COLUMN     "eliminacionSolicitadaEn" TIMESTAMP(3),
ADD COLUMN     "eliminadaEn" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "telefonos_bloqueados" (
    "hash" TEXT NOT NULL,
    "impago" BOOLEAN NOT NULL,
    "manual" BOOLEAN NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "telefonos_bloqueados_pkey" PRIMARY KEY ("hash")
);

-- Agregado a mano (Prisma no genera CHECK). El destino sigue siendo obligatorio en los envíos de la app, salvo si el
-- cliente eliminó su cuenta. Solo se puede quitar de un pedido que ya terminó.
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_cliente_segun_origen";
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cliente_segun_origen" CHECK (
  ("origen" = 'APP') = ("clienteId" IS NOT NULL)
  AND ("origen" = 'NEGOCIO' OR NOT "pagadoAnticipado")
  AND ("origen" = 'NEGOCIO' OR "tipoEntrega" = 'RECOGER' OR "anonimizadoEn" IS NOT NULL OR ("destinoLatitud" IS NOT NULL AND "destinoLongitud" IS NOT NULL))
);
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_anonimizado_terminado" CHECK (
  "anonimizadoEn" IS NULL OR "estado" IN ('ENTREGADO', 'CANCELADO', 'RECHAZADO', 'DEVUELTO')
);
