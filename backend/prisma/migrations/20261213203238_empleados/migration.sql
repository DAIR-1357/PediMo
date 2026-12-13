-- AlterEnum
ALTER TYPE "RolAcceso" ADD VALUE 'EMPLEADO';

-- AlterTable
ALTER TABLE "credenciales" ADD COLUMN     "empleadoId" INTEGER;

-- CreateTable
CREATE TABLE "empleados" (
    "id" SERIAL NOT NULL,
    "restauranteId" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bajaEn" TIMESTAMP(3),

    CONSTRAINT "empleados_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "empleados_restauranteId_idx" ON "empleados"("restauranteId");

-- CreateIndex
CREATE UNIQUE INDEX "credenciales_empleadoId_key" ON "credenciales"("empleadoId");

-- AddForeignKey
ALTER TABLE "empleados" ADD CONSTRAINT "empleados_restauranteId_fkey" FOREIGN KEY ("restauranteId") REFERENCES "restaurantes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credenciales" ADD CONSTRAINT "credenciales_empleadoId_fkey" FOREIGN KEY ("empleadoId") REFERENCES "empleados"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Escrito a mano: Prisma no genera CHECK. El dueño de la credencial debe corresponder al rol, ahora también para el empleado.
-- Se compara como texto porque PostgreSQL no deja usar el valor nuevo del enum en la misma transacción en que se agrega.
ALTER TABLE "credenciales" DROP CONSTRAINT "credenciales_dueno_segun_rol";
ALTER TABLE "credenciales" ADD CONSTRAINT "credenciales_dueno_segun_rol" CHECK (
  ("repartidorId" IS NOT NULL) = ("rol"::text = 'REPARTIDOR')
  AND ("restauranteId" IS NOT NULL) = ("rol"::text = 'RESTAURANTE')
  AND ("clienteId" IS NOT NULL) = ("rol"::text = 'CLIENTE')
  AND ("empleadoId" IS NOT NULL) = ("rol"::text = 'EMPLEADO')
);
