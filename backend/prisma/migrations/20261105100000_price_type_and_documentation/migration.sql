-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "documentsDoneAt" TIMESTAMP(3),
ADD COLUMN     "documentsDoneById" INTEGER,
ADD COLUMN     "priceFinal" BOOLEAN NOT NULL DEFAULT false;

