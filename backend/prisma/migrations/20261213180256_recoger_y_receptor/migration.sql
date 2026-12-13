-- CreateEnum
CREATE TYPE "TipoEntrega" AS ENUM ('ENVIO', 'RECOGER');

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "listoEn" TIMESTAMP(3),
ADD COLUMN     "receptorNombre" TEXT,
ADD COLUMN     "receptorTelefono" TEXT,
ADD COLUMN     "tipoEntrega" "TipoEntrega" NOT NULL DEFAULT 'ENVIO';

-- AlterTable
ALTER TABLE "restaurantes" ADD COLUMN     "aceptaRecoger" BOOLEAN NOT NULL DEFAULT false;

-- Escrito a mano: Prisma no genera CHECK.
-- Los que se recogen no tienen destino.
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_cliente_segun_origen";
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cliente_segun_origen" CHECK (
  ("origen" = 'APP') = ("clienteId" IS NOT NULL)
  AND ("origen" = 'NEGOCIO' OR NOT "pagadoAnticipado")
  AND ("origen" = 'NEGOCIO' OR "tipoEntrega" = 'RECOGER' OR ("destinoLatitud" IS NOT NULL AND "destinoLongitud" IS NOT NULL))
);
-- Los que se recogen no tienen repartidor: se resuelven igual, pero la causa no puede ser él.
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_cancelacion_tarjeta";
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cancelacion_tarjeta" CHECK (
  (NOT "porResolver" AND "causaCancelacion" IS NULL)
  OR ("estado" = 'CANCELADO' AND "metodoPago" = 'TARJETA' AND ("repartidorId" IS NOT NULL OR "tipoEntrega" = 'RECOGER') AND "porResolver" = ("causaCancelacion" IS NULL))
);
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_recoger" CHECK (
  ("tipoEntrega" = 'ENVIO' AND "listoEn" IS NULL)
  OR ("tipoEntrega" = 'RECOGER' AND "origen" = 'APP' AND "metodoPago" = 'TARJETA' AND "repartidorId" IS NULL AND "programadoPara" IS NULL
    AND "tarifaCliente" = 0 AND "pagoRepartidor" = 0 AND "comisionEnvio" = 0 AND "propina" = 0 AND "cargoPrioridad" = 0
    AND "causaCancelacion" IS DISTINCT FROM 'REPARTIDOR')
);
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_receptor" CHECK (
  ("receptorNombre" IS NULL) = ("receptorTelefono" IS NULL)
  AND ("receptorNombre" IS NULL OR ("origen" = 'APP' AND "metodoPago" = 'TARJETA' AND "tipoEntrega" = 'ENVIO'))
);
