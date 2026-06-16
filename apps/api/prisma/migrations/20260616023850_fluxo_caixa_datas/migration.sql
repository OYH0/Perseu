-- AlterTable
ALTER TABLE "Despesa" ADD COLUMN     "dataPrevistaPagamento" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Receita" ADD COLUMN     "dataPrevistaRecebimento" TIMESTAMP(3),
ADD COLUMN     "dataRecebimento" TIMESTAMP(3);
