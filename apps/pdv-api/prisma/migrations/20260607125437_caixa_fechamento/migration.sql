-- AlterTable
ALTER TABLE "Caixa" ADD COLUMN     "comprovante" JSONB,
ADD COLUMN     "diferenca" DECIMAL(12,2),
ADD COLUMN     "justificativa" TEXT,
ADD COLUMN     "supervisorId" TEXT,
ADD COLUMN     "supervisorNome" TEXT;
