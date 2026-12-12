-- A person's chosen cover photo. Nullable, no default: existing people keep the automatic cover.
ALTER TABLE "Person" ADD COLUMN "coverFileId" TEXT;
