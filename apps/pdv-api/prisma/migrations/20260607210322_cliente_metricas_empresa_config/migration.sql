-- AlterTable
ALTER TABLE "ClientePdv" ADD COLUMN     "progressoNivel" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ticketMedio" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "totalCompras" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ultimaCompraEm" TIMESTAMP(3),
ADD COLUMN     "valorTotalComprado" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "EmpresaPdv" ADD COLUMN     "exigirCliente" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "exigirCpf" BOOLEAN NOT NULL DEFAULT false;
