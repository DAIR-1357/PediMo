-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "cuotaServicio" DECIMAL(10,2) NOT NULL DEFAULT 5;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "cuotaServicio" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "propina" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "restaurantes" ADD COLUMN     "pedidoMinimo" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- Un pedido registrado por el negocio no lleva cuota ni propina.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cuota_propina_app" CHECK (
  "cuotaServicio" >= 0 AND "propina" >= 0 AND ("origen" = 'APP' OR ("cuotaServicio" = 0 AND "propina" = 0))
);
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_cuota_servicio" CHECK ("cuotaServicio" >= 0);
ALTER TABLE "restaurantes" ADD CONSTRAINT "restaurantes_pedido_minimo" CHECK ("pedidoMinimo" >= 0);
