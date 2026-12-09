-- AlterTable
ALTER TABLE "File" ADD COLUMN     "encNonce" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "vaultKeys" JSONB;
