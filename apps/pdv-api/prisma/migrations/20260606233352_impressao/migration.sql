-- CreateTable
CREATE TABLE "Impressora" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "tipo" TEXT NOT NULL DEFAULT 'browser',
    "ip" TEXT,
    "porta" INTEGER DEFAULT 9100,
    "modoImpressao" TEXT NOT NULL DEFAULT 'auto',
    "vias" INTEGER NOT NULL DEFAULT 1,
    "tipoDocumento" TEXT NOT NULL DEFAULT 'cupom_simples',
    "formasAutoImprimir" TEXT[] DEFAULT ARRAY['dinheiro', 'cartao_credito', 'cartao_debito', 'pix', 'fiado']::TEXT[],
    "padrao" BOOLEAN NOT NULL DEFAULT true,
    "ativa" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Impressora_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cupom" (
    "id" TEXT NOT NULL,
    "vendaId" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "impressoraId" TEXT,
    "tipoDocumento" TEXT NOT NULL DEFAULT 'cupom_simples',
    "conteudo" JSONB NOT NULL,
    "texto" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pendente',
    "erro" TEXT,
    "vias" INTEGER NOT NULL DEFAULT 1,
    "reimpressoes" INTEGER NOT NULL DEFAULT 0,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "impressoEm" TIMESTAMP(3),

    CONSTRAINT "Cupom_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Impressora_empresaId_ativa_idx" ON "Impressora"("empresaId", "ativa");

-- CreateIndex
CREATE INDEX "Cupom_vendaId_idx" ON "Cupom"("vendaId");

-- CreateIndex
CREATE INDEX "Cupom_empresaId_criadoEm_idx" ON "Cupom"("empresaId", "criadoEm");
