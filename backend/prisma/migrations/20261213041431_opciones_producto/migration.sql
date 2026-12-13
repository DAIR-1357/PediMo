-- CreateTable
CREATE TABLE "grupos_opciones" (
    "id" SERIAL NOT NULL,
    "productoId" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "minimo" INTEGER NOT NULL DEFAULT 0,
    "maximo" INTEGER NOT NULL DEFAULT 1,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "grupos_opciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "opciones_producto" (
    "id" SERIAL NOT NULL,
    "grupoId" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "precioExtra" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "opciones_producto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pedido_producto_opciones" (
    "id" SERIAL NOT NULL,
    "pedidoProductoId" INTEGER NOT NULL,
    "opcionId" INTEGER NOT NULL,
    "grupo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "precioExtra" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "pedido_producto_opciones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "grupos_opciones_productoId_idx" ON "grupos_opciones"("productoId");

-- CreateIndex
CREATE INDEX "opciones_producto_grupoId_idx" ON "opciones_producto"("grupoId");

-- CreateIndex
CREATE INDEX "pedido_producto_opciones_pedidoProductoId_idx" ON "pedido_producto_opciones"("pedidoProductoId");

-- CreateIndex
CREATE INDEX "pedido_producto_opciones_opcionId_idx" ON "pedido_producto_opciones"("opcionId");

-- AddForeignKey
ALTER TABLE "grupos_opciones" ADD CONSTRAINT "grupos_opciones_productoId_fkey" FOREIGN KEY ("productoId") REFERENCES "productos_menu"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "opciones_producto" ADD CONSTRAINT "opciones_producto_grupoId_fkey" FOREIGN KEY ("grupoId") REFERENCES "grupos_opciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedido_producto_opciones" ADD CONSTRAINT "pedido_producto_opciones_pedidoProductoId_fkey" FOREIGN KEY ("pedidoProductoId") REFERENCES "pedido_productos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedido_producto_opciones" ADD CONSTRAINT "pedido_producto_opciones_opcionId_fkey" FOREIGN KEY ("opcionId") REFERENCES "opciones_producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Agregado a mano (Prisma no genera CHECK).
ALTER TABLE "grupos_opciones" ADD CONSTRAINT "grupos_opciones_limites" CHECK ("minimo" >= 0 AND "maximo" >= 1 AND "maximo" >= "minimo");
ALTER TABLE "opciones_producto" ADD CONSTRAINT "opciones_producto_precio" CHECK ("precioExtra" >= 0);
