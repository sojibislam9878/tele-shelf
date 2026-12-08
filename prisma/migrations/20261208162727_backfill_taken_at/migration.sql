-- Gallery sorts by takenAt; give existing rows their upload time.
UPDATE "File" SET "takenAt" = "createdAt" WHERE "takenAt" IS NULL;
