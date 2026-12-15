-- CreateTable
CREATE TABLE "usos_cupon_eliminados" (
    "hash" TEXT NOT NULL,
    "cuponId" INTEGER NOT NULL,
    "usos" INTEGER NOT NULL,

    CONSTRAINT "usos_cupon_eliminados_pkey" PRIMARY KEY ("hash","cuponId")
);

-- AddForeignKey
ALTER TABLE "usos_cupon_eliminados" ADD CONSTRAINT "usos_cupon_eliminados_cuponId_fkey" FOREIGN KEY ("cuponId") REFERENCES "cupones"("id") ON DELETE CASCADE ON UPDATE CASCADE;
