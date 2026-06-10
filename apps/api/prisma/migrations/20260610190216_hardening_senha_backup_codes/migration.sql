-- AlterTable
ALTER TABLE "Usuario" ADD COLUMN     "backupCodes" JSONB,
ADD COLUMN     "forcarTrocaSenha" BOOLEAN NOT NULL DEFAULT false;
