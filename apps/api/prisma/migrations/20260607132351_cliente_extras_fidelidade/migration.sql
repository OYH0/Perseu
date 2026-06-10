-- AlterTable
ALTER TABLE "Cliente" ADD COLUMN     "cashback" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "nascimento" TIMESTAMP(3),
ADD COLUMN     "nivel" TEXT NOT NULL DEFAULT 'bronze',
ADD COLUMN     "observacoes" TEXT,
ADD COLUMN     "pontos" INTEGER NOT NULL DEFAULT 0;
