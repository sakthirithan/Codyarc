BEGIN;
ALTER TABLE "Workspace" ADD COLUMN "live" BOOLEAN NOT NULL DEFAULT false, ADD COLUMN "treeRevision" INTEGER NOT NULL DEFAULT 0;
UPDATE "Workspace" SET "live"=true WHERE "id" IN (SELECT "workspaceId" FROM "Member" UNION SELECT "workspaceId" FROM "Invitation");
ALTER TABLE "Entry" ADD COLUMN "snapshot" BYTEA, ADD COLUMN "snapshotRevision" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "Edit" (
 "entryId" UUID NOT NULL REFERENCES "Entry"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "revision" INTEGER NOT NULL,
 "data" BYTEA NOT NULL,
 PRIMARY KEY ("entryId","revision")
);
COMMIT;
