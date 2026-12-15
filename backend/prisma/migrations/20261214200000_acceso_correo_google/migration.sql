-- Se entra con correo y contraseña o con Google. El teléfono se queda en la cuenta, pero ya no sirve para entrar.
-- No borra cuentas. Solo quita de verificaciones_telefono los tokens para crear la contraseña, que duraban 15 minutos.

-- CreateEnum
CREATE TYPE "Ambito" AS ENUM ('CLIENTE', 'TRABAJO');

-- DropIndex
DROP INDEX "verificaciones_telefono_registroHash_key";

-- AlterTable
ALTER TABLE "clientes" ALTER COLUMN "telefono" DROP NOT NULL;

-- AlterTable
ALTER TABLE "credenciales" ADD COLUMN     "ambito" "Ambito" NOT NULL DEFAULT 'TRABAJO',
ADD COLUMN     "correo" TEXT,
ADD COLUMN     "googleSub" TEXT,
ALTER COLUMN "secretoHash" DROP NOT NULL;

-- AlterTable
ALTER TABLE "verificaciones_telefono" DROP COLUMN "registroHash",
DROP COLUMN "registroVence";

-- CreateTable
CREATE TABLE "verificaciones_correo" (
    "id" SERIAL NOT NULL,
    "correo" TEXT NOT NULL,
    "codigoHash" TEXT NOT NULL,
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "venceEn" TIMESTAMP(3) NOT NULL,
    "registroHash" TEXT,
    "registroVence" TIMESTAMP(3),

    CONSTRAINT "verificaciones_correo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "verificaciones_correo_registroHash_key" ON "verificaciones_correo"("registroHash");

-- CreateIndex
CREATE INDEX "verificaciones_correo_correo_creadaEn_idx" ON "verificaciones_correo"("correo", "creadaEn");

-- CreateIndex
CREATE INDEX "verificaciones_correo_creadaEn_idx" ON "verificaciones_correo"("creadaEn");

-- Escrito a mano desde aquí: Prisma no llena datos ni genera CHECK.
UPDATE "credenciales" SET "ambito" = 'CLIENTE' WHERE "rol" = 'CLIENTE';

-- CreateIndex
CREATE UNIQUE INDEX "credenciales_ambito_correo_key" ON "credenciales"("ambito", "correo");

-- CreateIndex
CREATE UNIQUE INDEX "credenciales_ambito_googleSub_key" ON "credenciales"("ambito", "googleSub");

ALTER TABLE "credenciales" ADD CONSTRAINT "credenciales_ambito_segun_rol" CHECK (("ambito" = 'CLIENTE') = ("rol"::text = 'CLIENTE'));
-- El administrador no entra con Google.
ALTER TABLE "credenciales" ADD CONSTRAINT "credenciales_administrador_sin_google" CHECK ("rol"::text <> 'ADMINISTRADOR' OR "googleSub" IS NULL);
-- El correo se guarda en minúsculas: si no, dos cuentas podrían tener el mismo.
ALTER TABLE "credenciales" ADD CONSTRAINT "credenciales_correo_minusculas" CHECK ("correo" = lower("correo"));
-- El cliente ya puede no tener teléfono. Sigue sin llevar telefonoAcceso, y los demás sin telefonoCliente.
ALTER TABLE "credenciales" DROP CONSTRAINT "credenciales_telefono_segun_rol";
ALTER TABLE "credenciales" ADD CONSTRAINT "credenciales_telefono_segun_rol" CHECK (
  CASE WHEN "rol"::text = 'CLIENTE' THEN "telefonoAcceso" IS NULL ELSE "telefonoCliente" IS NULL END
);
