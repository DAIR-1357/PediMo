-- AlterTable
ALTER TABLE "credenciales" ADD COLUMN     "telefonoAcceso" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "credenciales_telefonoAcceso_key" ON "credenciales"("telefonoAcceso");
