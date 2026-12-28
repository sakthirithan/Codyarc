BEGIN;
CREATE TABLE "Workspace" (
 "id" UUID PRIMARY KEY,
 "ownerId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "name" VARCHAR(80) NOT NULL,
 "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE UNIQUE INDEX "Workspace_ownerId_name_key" ON "Workspace" ("ownerId","name");
CREATE TABLE "Entry" (
 "id" UUID PRIMARY KEY,
 "workspaceId" UUID NOT NULL REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "path" VARCHAR(512) NOT NULL,
 "dir" BOOLEAN NOT NULL,
 "text" TEXT NOT NULL DEFAULT '',
 "bytes" INTEGER NOT NULL DEFAULT 0 CHECK ("bytes" = octet_length("text") AND "bytes" <= 1048576),
 "revision" INTEGER NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX "Entry_workspaceId_path_key" ON "Entry" ("workspaceId","path");
COMMIT;
