-- AlterTable
ALTER TABLE "productos_menu" ADD COLUMN     "descripcion" TEXT,
ADD COLUMN     "imagenId" UUID,
ADD COLUMN     "orden" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "seccion" TEXT;

-- AlterTable
ALTER TABLE "restaurantes" ADD COLUMN     "abierto" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "categoriaId" INTEGER,
ADD COLUMN     "horario" JSONB,
ADD COLUMN     "logoId" UUID,
ADD COLUMN     "portadaId" UUID,
ADD COLUMN     "recibePedidosApp" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tiempoPreparacionMin" INTEGER NOT NULL DEFAULT 20;

-- CreateTable
CREATE TABLE "categorias" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "icono" TEXT NOT NULL,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "activa" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "categorias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "imagenes" (
    "id" UUID NOT NULL,
    "contenido" BYTEA NOT NULL,
    "tipoMime" TEXT NOT NULL,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "imagenes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categorias_nombre_key" ON "categorias"("nombre");

-- AddForeignKey
ALTER TABLE "restaurantes" ADD CONSTRAINT "restaurantes_categoriaId_fkey" FOREIGN KEY ("categoriaId") REFERENCES "categorias"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restaurantes" ADD CONSTRAINT "restaurantes_portadaId_fkey" FOREIGN KEY ("portadaId") REFERENCES "imagenes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restaurantes" ADD CONSTRAINT "restaurantes_logoId_fkey" FOREIGN KEY ("logoId") REFERENCES "imagenes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos_menu" ADD CONSTRAINT "productos_menu_imagenId_fkey" FOREIGN KEY ("imagenId") REFERENCES "imagenes"("id") ON DELETE SET NULL ON UPDATE CASCADE;
