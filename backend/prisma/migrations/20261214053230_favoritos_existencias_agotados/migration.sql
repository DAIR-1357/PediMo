-- AlterTable
ALTER TABLE "pagos" ADD COLUMN     "quitado" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "quitadoDevueltoEn" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "pedido_productos" ADD COLUMN     "apartados" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "pedidos" ADD COLUMN     "quitados" JSONB,
ADD COLUMN     "quitarAgotados" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "productos_menu" ADD COLUMN     "existencias" INTEGER,
ADD COLUMN     "horario" JSONB;

-- CreateTable
CREATE TABLE "favoritos_cliente" (
    "clienteId" INTEGER NOT NULL,
    "restauranteId" INTEGER NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "favoritos_cliente_pkey" PRIMARY KEY ("clienteId","restauranteId")
);

-- CreateIndex
CREATE INDEX "favoritos_cliente_restauranteId_idx" ON "favoritos_cliente"("restauranteId");

-- AddForeignKey
ALTER TABLE "favoritos_cliente" ADD CONSTRAINT "favoritos_cliente_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favoritos_cliente" ADD CONSTRAINT "favoritos_cliente_restauranteId_fkey" FOREIGN KEY ("restauranteId") REFERENCES "restaurantes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Escrito a mano: Prisma no genera CHECK.
ALTER TABLE "productos_menu" ADD CONSTRAINT "productos_existencias" CHECK ("existencias" >= 0);
ALTER TABLE "pedido_productos" ADD CONSTRAINT "pedido_productos_apartados" CHECK ("apartados" >= 0);
-- Solo se quita algo si el cliente lo permitió, y eso solo se elige en la app.
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_quitados" CHECK (
  ("quitados" IS NULL OR "quitarAgotados") AND (NOT "quitarAgotados" OR "origen" = 'APP')
);
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_quitado" CHECK (
  "quitado" BETWEEN 0 AND "monto" AND ("quitadoDevueltoEn" IS NULL OR "quitado" > 0)
);
