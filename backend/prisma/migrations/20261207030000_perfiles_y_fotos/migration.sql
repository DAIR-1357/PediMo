-- CreateEnum
CREATE TYPE "TipoVehiculo" AS ENUM ('MOTOCICLETA', 'BICICLETA');

-- CreateEnum
CREATE TYPE "TipoFoto" AS ENUM ('INE_FRENTE', 'INE_REVERSO', 'LICENCIA_FRENTE', 'LICENCIA_REVERSO', 'POLIZA_SEGURO', 'NEGOCIO', 'ROSTRO', 'VEHICULO');

-- AlterTable
ALTER TABLE "repartidores" ADD COLUMN     "fechaNacimiento" DATE,
ADD COLUMN     "licenciaVence" DATE,
ADD COLUMN     "perfilPendiente" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "placas" TEXT,
ADD COLUMN     "seguroVence" DATE,
ADD COLUMN     "tipoVehiculo" "TipoVehiculo",
ADD COLUMN     "vehiculoColor" TEXT,
ADD COLUMN     "vehiculoMarca" TEXT,
ADD COLUMN     "vehiculoModelo" TEXT,
ADD COLUMN     "vehiculoPropio" BOOLEAN;

-- AlterTable
ALTER TABLE "restaurantes" ADD COLUMN     "giro" TEXT,
ADD COLUMN     "latitud" DECIMAL(9,6),
ADD COLUMN     "longitud" DECIMAL(9,6);

-- AlterTable
ALTER TABLE "solicitudes" ADD COLUMN     "avisoAceptadoEn" TIMESTAMP(3),
ADD COLUMN     "fechaNacimiento" DATE,
ADD COLUMN     "giro" TEXT,
ADD COLUMN     "latitud" DECIMAL(9,6),
ADD COLUMN     "licenciaVence" DATE,
ADD COLUMN     "longitud" DECIMAL(9,6),
ADD COLUMN     "placas" TEXT,
ADD COLUMN     "seguroVence" DATE,
ADD COLUMN     "tipoVehiculo" "TipoVehiculo",
ADD COLUMN     "vehiculoPropio" BOOLEAN;

-- CreateTable
CREATE TABLE "fotos" (
    "id" UUID NOT NULL,
    "tipo" "TipoFoto" NOT NULL,
    "contenido" BYTEA NOT NULL,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "solicitudId" INTEGER,
    "repartidorId" INTEGER,
    "restauranteId" INTEGER,

    CONSTRAINT "fotos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fotos_solicitudId_idx" ON "fotos"("solicitudId");

-- CreateIndex
CREATE INDEX "fotos_repartidorId_idx" ON "fotos"("repartidorId");

-- CreateIndex
CREATE INDEX "fotos_restauranteId_idx" ON "fotos"("restauranteId");

-- AddForeignKey
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_solicitudId_fkey" FOREIGN KEY ("solicitudId") REFERENCES "solicitudes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_repartidorId_fkey" FOREIGN KEY ("repartidorId") REFERENCES "repartidores"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_restauranteId_fkey" FOREIGN KEY ("restauranteId") REFERENCES "restaurantes"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Agregado a mano (Prisma no genera CHECK): cada foto tiene un solo dueño.
ALTER TABLE "fotos" ADD CONSTRAINT "fotos_un_dueno" CHECK (num_nonnulls("solicitudId", "repartidorId", "restauranteId") = 1);
