-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "ciSubmissionDate" TIMESTAMP(3),
ADD COLUMN     "commodity" TEXT,
ADD COLUMN     "containerNo" TEXT,
ADD COLUMN     "customClearedDate" TIMESTAMP(3),
ADD COLUMN     "customClearedRef" TEXT,
ADD COLUMN     "docReceivedDate" TIMESTAMP(3),
ADD COLUMN     "emptyContainerDepositDate" TIMESTAMP(3),
ADD COLUMN     "emptyTruckDischargeDate" TIMESTAMP(3),
ADD COLUMN     "freeTime" TEXT,
ADD COLUMN     "hblNo" TEXT,
ADD COLUMN     "igmNo" TEXT,
ADD COLUMN     "invoiceDate" TIMESTAMP(3),
ADD COLUMN     "invoiceNo" INTEGER,
ADD COLUMN     "invoiceRemarks" TEXT,
ADD COLUMN     "jobNo" TEXT,
ADD COLUMN     "latestStatus" TEXT,
ADD COLUMN     "lcTtBankDocNo" TEXT,
ADD COLUMN     "mblNo" TEXT,
ADD COLUMN     "mop" TEXT,
ADD COLUMN     "shipperName" TEXT,
ADD COLUMN     "transactionDate" TIMESTAMP(3),
ADD COLUMN     "truckReachedWarehouseDate" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "Job_invoiceNo_key" ON "Job"("invoiceNo");
