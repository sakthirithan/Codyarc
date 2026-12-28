ALTER TABLE "Session"
  ADD COLUMN "publicId" UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN "device" VARCHAR(60) NOT NULL DEFAULT 'Browser';

CREATE UNIQUE INDEX "Session_publicId_key" ON "Session"("publicId");
