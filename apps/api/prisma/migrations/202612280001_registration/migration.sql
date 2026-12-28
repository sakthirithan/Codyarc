BEGIN;
CREATE TABLE "User" (
    "id" UUID PRIMARY KEY,
    "email" VARCHAR(254) NOT NULL,
    "displayName" VARCHAR(80) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "emailVerifiedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "User_normalized_email" CHECK ("email" = lower(btrim("email")))
);
CREATE UNIQUE INDEX "User_email_key" ON "User" ("email");
CREATE TABLE "Registration" (
    "digest" CHAR(64) PRIMARY KEY,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX "Registration_expiresAt_idx" ON "Registration" ("expiresAt");
CREATE TABLE "RegistrationLimit" (
    "key" CHAR(64) PRIMARY KEY,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "count" INTEGER NOT NULL CHECK ("count" > 0)
);
CREATE INDEX "RegistrationLimit_expiresAt_idx" ON "RegistrationLimit" ("expiresAt");
COMMIT;
