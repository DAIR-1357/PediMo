-- AlterTable
ALTER TABLE "pedido_productos" ADD COLUMN     "precioLista" DECIMAL(10,2);

-- CreateTable
CREATE TABLE "promociones" (
    "id" SERIAL NOT NULL,
    "restauranteId" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "porcentaje" INTEGER NOT NULL,
    "inicio" DATE NOT NULL,
    "fin" DATE NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "todoElMenu" BOOLEAN NOT NULL DEFAULT false,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promociones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_ProductoMenuToPromocion" (
    "A" INTEGER NOT NULL,
    "B" INTEGER NOT NULL,

    CONSTRAINT "_ProductoMenuToPromocion_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "promociones_restauranteId_idx" ON "promociones"("restauranteId");

-- CreateIndex
CREATE INDEX "_ProductoMenuToPromocion_B_index" ON "_ProductoMenuToPromocion"("B");

-- AddForeignKey
ALTER TABLE "promociones" ADD CONSTRAINT "promociones_restauranteId_fkey" FOREIGN KEY ("restauranteId") REFERENCES "restaurantes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ProductoMenuToPromocion" ADD CONSTRAINT "_ProductoMenuToPromocion_A_fkey" FOREIGN KEY ("A") REFERENCES "productos_menu"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_ProductoMenuToPromocion" ADD CONSTRAINT "_ProductoMenuToPromocion_B_fkey" FOREIGN KEY ("B") REFERENCES "promociones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "promociones" ADD CONSTRAINT "promociones_porcentaje" CHECK ("porcentaje" BETWEEN 5 AND 70);
ALTER TABLE "promociones" ADD CONSTRAINT "promociones_fechas" CHECK ("fin" >= "inicio");
ALTER TABLE "pedido_productos" ADD CONSTRAINT "pedido_productos_precio_lista" CHECK ("precioLista" IS NULL OR "precioLista" > "precioUnitario");
