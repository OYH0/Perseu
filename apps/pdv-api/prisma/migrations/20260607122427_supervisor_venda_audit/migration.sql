-- AlterTable
ALTER TABLE "OperadorPdv" ADD COLUMN     "supervisor" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Venda" ADD COLUMN     "supervisorId" TEXT,
ADD COLUMN     "supervisorNome" TEXT;
