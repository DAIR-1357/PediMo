-- CreateEnum
CREATE TYPE "RolAcceso" AS ENUM ('REPARTIDOR', 'RESTAURANTE', 'ADMINISTRADOR');

-- CreateTable
CREATE TABLE "credenciales" (
    "id" SERIAL NOT NULL,
    "rol" "RolAcceso" NOT NULL,
    "repartidorId" INTEGER,
    "restauranteId" INTEGER,
    "secretoHash" TEXT NOT NULL,
    "intentosFallidos" INTEGER NOT NULL DEFAULT 0,
    "bloqueadaHasta" TIMESTAMP(3),
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadaEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "credenciales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sesiones" (
    "id" SERIAL NOT NULL,
    "credencialId" INTEGER NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiraEn" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sesiones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "credenciales_repartidorId_key" ON "credenciales"("repartidorId");

-- CreateIndex
CREATE UNIQUE INDEX "credenciales_restauranteId_key" ON "credenciales"("restauranteId");

-- CreateIndex
CREATE UNIQUE INDEX "sesiones_tokenHash_key" ON "sesiones"("tokenHash");

-- CreateIndex
CREATE INDEX "sesiones_credencialId_idx" ON "sesiones"("credencialId");

-- AddForeignKey
ALTER TABLE "credenciales" ADD CONSTRAINT "credenciales_repartidorId_fkey" FOREIGN KEY ("repartidorId") REFERENCES "repartidores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credenciales" ADD CONSTRAINT "credenciales_restauranteId_fkey" FOREIGN KEY ("restauranteId") REFERENCES "restaurantes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_credencialId_fkey" FOREIGN KEY ("credencialId") REFERENCES "credenciales"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Agregado a mano (Prisma no genera CHECK): el dueño debe corresponder al rol.
ALTER TABLE "credenciales" ADD CONSTRAINT "credenciales_dueno_segun_rol" CHECK (
  ("repartidorId" IS NOT NULL) = ("rol" = 'REPARTIDOR')
  AND ("restauranteId" IS NOT NULL) = ("rol" = 'RESTAURANTE')
);
