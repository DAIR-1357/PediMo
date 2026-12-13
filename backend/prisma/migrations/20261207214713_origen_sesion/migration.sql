-- CreateEnum
CREATE TYPE "OrigenSesion" AS ENUM ('WEB', 'APP');

-- AlterTable
ALTER TABLE "sesiones" ADD COLUMN     "origen" "OrigenSesion" NOT NULL DEFAULT 'WEB';
