-- CreateTable
CREATE TABLE "DeletedShipment" (
    "id" SERIAL NOT NULL,
    "billNumber" TEXT NOT NULL,
    "partyName" TEXT NOT NULL,
    "status" "JobStatus" NOT NULL,
    "category" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "jobCreatedAt" TIMESTAMP(3) NOT NULL,
    "deletedById" INTEGER,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeletedShipment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DeletedShipment_deletedAt_idx" ON "DeletedShipment"("deletedAt");

