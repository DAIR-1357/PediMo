-- AlterTable
ALTER TABLE "credenciales" ADD COLUMN     "activacionHash" TEXT,
ADD COLUMN     "activacionVence" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "credenciales_activacionHash_key" ON "credenciales"("activacionHash");

