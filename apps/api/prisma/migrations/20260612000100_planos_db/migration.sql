-- #66 v2: Plano vira entidade no banco; Assinatura ganha planoId (FK), proximaCobranca,
-- observacoes e campos de preparação p/ gateway (provedorPagamento/customerId/subscriptionId).

CREATE TABLE "Plano" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "precoMensal" DOUBLE PRECISION,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "maxEmpresas" INTEGER,
    "maxTiposEstoque" INTEGER,
    "maxUsuariosCrm" INTEGER,
    "maxOperadoresPdv" INTEGER,
    "apiLiberada" BOOLEAN NOT NULL DEFAULT false,
    "relatoriosAvancados" BOOLEAN NOT NULL DEFAULT false,
    "multiUnidade" BOOLEAN NOT NULL DEFAULT false,
    "suportePrioritario" BOOLEAN NOT NULL DEFAULT false,
    "whiteLabel" BOOLEAN NOT NULL DEFAULT false,
    "modulos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Plano_pkey" PRIMARY KEY ("id")
);

-- Seed dos planos iniciais (a FK de Assinatura.planoId exige que existam já na migration).
INSERT INTO "Plano" ("id","nome","descricao","precoMensal","maxEmpresas","maxTiposEstoque","maxUsuariosCrm","maxOperadoresPdv","apiLiberada","relatoriosAvancados","multiUnidade","suportePrioritario","whiteLabel","modulos","atualizadoEm") VALUES
  ('base','Base','Para operações iniciando',99,2,2,5,10,false,false,false,false,false,ARRAY['financeiro','crm','estoque']::TEXT[],CURRENT_TIMESTAMP),
  ('pro','Pro','Para operações em crescimento',199,5,5,NULL,NULL,true,true,true,false,false,ARRAY['financeiro','crm','estoque','pedidos','alertas']::TEXT[],CURRENT_TIMESTAMP),
  ('enterprise','Enterprise','Para redes e franquias',399,NULL,NULL,NULL,NULL,true,true,true,true,false,ARRAY[]::TEXT[],CURRENT_TIMESTAMP),
  ('custom','Custom','Sob consulta — contrato dedicado',NULL,NULL,NULL,NULL,NULL,true,true,true,true,true,ARRAY[]::TEXT[],CURRENT_TIMESTAMP);

-- Assinatura: plano (string) -> planoId (FK), novos campos de controle e gateway.
ALTER TABLE "Assinatura" ADD COLUMN "planoId" TEXT;
UPDATE "Assinatura" SET "planoId" = "plano";
UPDATE "Assinatura" SET "planoId" = 'base' WHERE "planoId" IS NULL OR "planoId" NOT IN ('base','pro','enterprise','custom');
ALTER TABLE "Assinatura" ALTER COLUMN "planoId" SET NOT NULL;
ALTER TABLE "Assinatura" ALTER COLUMN "planoId" SET DEFAULT 'pro';
ALTER TABLE "Assinatura" DROP COLUMN "plano";

ALTER TABLE "Assinatura" ADD COLUMN "proximaCobranca" TIMESTAMP(3);
ALTER TABLE "Assinatura" ADD COLUMN "observacoes" TEXT;
ALTER TABLE "Assinatura" ADD COLUMN "provedorPagamento" TEXT;
ALTER TABLE "Assinatura" ADD COLUMN "customerId" TEXT;
ALTER TABLE "Assinatura" ADD COLUMN "subscriptionId" TEXT;

ALTER TABLE "Assinatura" ADD CONSTRAINT "Assinatura_planoId_fkey" FOREIGN KEY ("planoId") REFERENCES "Plano"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
