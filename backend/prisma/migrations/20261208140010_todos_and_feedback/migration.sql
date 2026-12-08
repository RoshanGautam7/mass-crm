-- CreateEnum
CREATE TYPE "FeedbackKind" AS ENUM ('FEATURE', 'BUG');

-- CreateEnum
CREATE TYPE "FeedbackStatus" AS ENUM ('NEW', 'PLANNED', 'DONE', 'WONT_DO');

-- CreateTable
CREATE TABLE "Todo" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "dueDate" TIMESTAMP(3),
    "done" BOOLEAN NOT NULL DEFAULT false,
    "doneAt" TIMESTAMP(3),
    "assignedToId" INTEGER NOT NULL,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Todo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Feedback" (
    "id" SERIAL NOT NULL,
    "kind" "FeedbackKind" NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "status" "FeedbackStatus" NOT NULL DEFAULT 'NEW',
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Todo_assignedToId_done_idx" ON "Todo"("assignedToId", "done");

-- CreateIndex
CREATE INDEX "Feedback_kind_status_idx" ON "Feedback"("kind", "status");

-- AddForeignKey
ALTER TABLE "Todo" ADD CONSTRAINT "Todo_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The two new permissions, given once to the Owner role. The owner can change this in the app.
INSERT INTO "Permission" ("key", "label", "groupName") VALUES
  ('todos.assign', 'Give to do items to other people and see everyone''s to do list', 'To do'),
  ('feedback.manage', 'See and manage feature ideas and bugs found', 'Admin')
ON CONFLICT ("key") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT r."id", p."id" FROM "Role" r, "Permission" p
WHERE r."name" = 'Owner' AND p."key" IN ('todos.assign', 'feedback.manage')
ON CONFLICT DO NOTHING;
