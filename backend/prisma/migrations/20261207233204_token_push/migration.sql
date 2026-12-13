-- AlterTable
ALTER TABLE "sesiones" ADD COLUMN     "tokenPush" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "sesiones_tokenPush_key" ON "sesiones"("tokenPush");

