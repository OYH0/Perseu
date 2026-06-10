-- AlterTable
ALTER TABLE "Venda" ADD COLUMN     "cancelSupervisor" TEXT,
ADD COLUMN     "canceladaEm" TIMESTAMP(3),
ADD COLUMN     "canceladaPorId" TEXT,
ADD COLUMN     "canceladaPorNome" TEXT,
ADD COLUMN     "motivoCancelamento" TEXT;
