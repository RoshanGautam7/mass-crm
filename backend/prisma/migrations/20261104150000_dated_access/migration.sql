-- A role is now given to a person for a period (dated access), instead of one role on the user plus separate temporary entries.

-- CreateTable
CREATE TABLE "UserAccess" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "roleId" INTEGER NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserAccess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserAccess_userId_idx" ON "UserAccess"("userId");

-- AddForeignKey
ALTER TABLE "UserAccess" ADD CONSTRAINT "UserAccess_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserAccess" ADD CONSTRAINT "UserAccess_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Everyone keeps the role they have today, as permanent access:
-- 1 Jan 2001 to 31 Dec 2099, in Nepal time (stored as UTC).
INSERT INTO "UserAccess" ("userId", "roleId", "startDate", "endDate")
SELECT "id", "roleId", TIMESTAMP '2000-12-31 18:15:00', TIMESTAMP '2099-12-31 18:14:59.999' FROM "User";

-- DropForeignKey
ALTER TABLE "TempAssignment" DROP CONSTRAINT "TempAssignment_userId_fkey";

-- DropForeignKey
ALTER TABLE "TempAssignmentPermission" DROP CONSTRAINT "TempAssignmentPermission_assignmentId_fkey";

-- DropForeignKey
ALTER TABLE "TempAssignmentPermission" DROP CONSTRAINT "TempAssignmentPermission_permissionId_fkey";

-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_roleId_fkey";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "roleId";

-- DropTable
DROP TABLE "TempAssignment";

-- DropTable
DROP TABLE "TempAssignmentPermission";
