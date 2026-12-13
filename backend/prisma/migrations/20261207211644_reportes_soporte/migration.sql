-- CreateEnum
CREATE TYPE "CategoriaReporte" AS ENUM ('PEDIDO', 'COBRO', 'CUENTA', 'APP', 'ACCIDENTE', 'OTRO');

-- CreateEnum
CREATE TYPE "EstadoReporte" AS ENUM ('ABIERTO', 'RESUELTO');

-- CreateTable
CREATE TABLE "reportes_soporte" (
    "id" SERIAL NOT NULL,
    "idRegistro" TEXT NOT NULL,
    "categoria" "CategoriaReporte" NOT NULL,
    "descripcion" TEXT NOT NULL,
    "estado" "EstadoReporte" NOT NULL DEFAULT 'ABIERTO',
    "respuesta" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resueltoEn" TIMESTAMP(3),
    "repartidorId" INTEGER,
    "restauranteId" INTEGER,
    "pedidoId" INTEGER,

    CONSTRAINT "reportes_soporte_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reportes_soporte_idRegistro_key" ON "reportes_soporte"("idRegistro");

-- CreateIndex
CREATE INDEX "reportes_soporte_repartidorId_idx" ON "reportes_soporte"("repartidorId");

-- CreateIndex
CREATE INDEX "reportes_soporte_restauranteId_idx" ON "reportes_soporte"("restauranteId");

-- CreateIndex
CREATE INDEX "reportes_soporte_pedidoId_idx" ON "reportes_soporte"("pedidoId");

-- CreateIndex
CREATE INDEX "reportes_soporte_estado_idx" ON "reportes_soporte"("estado");

-- AddForeignKey
ALTER TABLE "reportes_soporte" ADD CONSTRAINT "reportes_soporte_repartidorId_fkey" FOREIGN KEY ("repartidorId") REFERENCES "repartidores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reportes_soporte" ADD CONSTRAINT "reportes_soporte_restauranteId_fkey" FOREIGN KEY ("restauranteId") REFERENCES "restaurantes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reportes_soporte" ADD CONSTRAINT "reportes_soporte_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "pedidos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Agregado a mano (Prisma no genera CHECK): cada reporte tiene un solo dueño.
ALTER TABLE "reportes_soporte" ADD CONSTRAINT "reportes_soporte_un_dueno" CHECK (num_nonnulls("repartidorId", "restauranteId") = 1);
