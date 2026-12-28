BEGIN;
CREATE TABLE "Member" (
 "workspaceId" UUID NOT NULL REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "role" TEXT NOT NULL CHECK ("role" IN ('editor','viewer')),
 PRIMARY KEY ("workspaceId","userId")
);
CREATE INDEX "Member_userId_idx" ON "Member" ("userId");
CREATE TABLE "Invitation" (
 "id" UUID PRIMARY KEY,
 "workspaceId" UUID NOT NULL REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "email" TEXT,
 "role" TEXT NOT NULL CHECK ("role" IN ('editor','viewer')),
 "digest" TEXT NOT NULL,
 "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE UNIQUE INDEX "Invitation_digest_key" ON "Invitation" ("digest");
CREATE INDEX "Invitation_workspaceId_idx" ON "Invitation" ("workspaceId");
CREATE INDEX "Invitation_email_idx" ON "Invitation" ("email");
COMMIT;
