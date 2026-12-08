-- CreateTable
CREATE TABLE "ReimbursableBill" (
    "id" SERIAL NOT NULL,
    "jobId" INTEGER NOT NULL,
    "billDate" TIMESTAMP(3) NOT NULL,
    "items" JSONB NOT NULL,
    "steamerBills" JSONB NOT NULL,
    "workDetails" JSONB NOT NULL,
    "billAttached" BOOLEAN NOT NULL DEFAULT false,
    "pragyapanAttached" BOOLEAN NOT NULL DEFAULT false,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReimbursableBill_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReimbursableBill_jobId_key" ON "ReimbursableBill"("jobId");

-- AddForeignKey
ALTER TABLE "ReimbursableBill" ADD CONSTRAINT "ReimbursableBill_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "Job"("id") ON DELETE CASCADE ON UPDATE CASCADE;
