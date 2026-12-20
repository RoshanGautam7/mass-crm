-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "bhairahawaDocReceivedDate" TIMESTAMP(3),
ADD COLUMN     "bookingBy" TEXT,
ADD COLUMN     "containerFill" TEXT,
ADD COLUMN     "isLcl" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kolkataDocReceivedDate" TIMESTAMP(3),
ADD COLUMN     "lcDate" TIMESTAMP(3),
ADD COLUMN     "remarks" TEXT;
