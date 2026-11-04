-- CreateEnum
CREATE TYPE "PartyDocumentKind" AS ENUM ('PAN', 'EXIM');

-- AlterTable
ALTER TABLE "Party" ADD COLUMN     "eximCode" TEXT,
ADD COLUMN     "panNumber" TEXT;

-- CreateTable
CREATE TABLE "PartyDocument" (
    "id" SERIAL NOT NULL,
    "partyId" INTEGER NOT NULL,
    "kind" "PartyDocumentKind" NOT NULL,
    "originalName" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedById" INTEGER,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartyDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PartyDocument_partyId_kind_key" ON "PartyDocument"("partyId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "Party_panNumber_key" ON "Party"("panNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Party_eximCode_key" ON "Party"("eximCode");

-- AddForeignKey
ALTER TABLE "PartyDocument" ADD CONSTRAINT "PartyDocument_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "Party"("id") ON DELETE CASCADE ON UPDATE CASCADE;

