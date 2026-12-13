-- AlterTable
ALTER TABLE "pagos" ADD COLUMN     "montoDevuelto" DECIMAL(10,2);

-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "cargoCancelacionPorcentaje" INTEGER NOT NULL DEFAULT 50;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "porcentajeCancelacion" INTEGER;

-- Escrito a mano: Prisma no genera CHECK.
-- El cliente puede cancelar con cargo aunque ningún repartidor lo haya tomado.
ALTER TABLE "pedidos" DROP CONSTRAINT "pedidos_cancelacion_tarjeta";
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cancelacion_tarjeta" CHECK (
  (NOT "porResolver" AND "causaCancelacion" IS NULL)
  OR ("estado" = 'CANCELADO' AND "metodoPago" = 'TARJETA' AND ("repartidorId" IS NOT NULL OR "tipoEntrega" = 'RECOGER' OR "causaCancelacion" = 'DESISTIO') AND "porResolver" = ("causaCancelacion" IS NULL))
);
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_porcentaje_cancelacion" CHECK (
  ("porcentajeCancelacion" IS NULL OR ("porcentajeCancelacion" BETWEEN 0 AND 100 AND "origen" = 'APP' AND "metodoPago" = 'TARJETA'))
  AND ("causaCancelacion" IS DISTINCT FROM 'DESISTIO' OR "porcentajeCancelacion" IS NOT NULL)
);
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_cargo_cancelacion" CHECK ("cargoCancelacionPorcentaje" BETWEEN 0 AND 100);
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_monto_devuelto" CHECK ("montoDevuelto" IS NULL OR ("montoDevuelto" > 0 AND "montoDevuelto" <= "monto"));
