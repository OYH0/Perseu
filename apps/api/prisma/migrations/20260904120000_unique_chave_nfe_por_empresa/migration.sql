-- Trava de NF-e duplicada no BANCO (auditoria 2026-09-03).
--
-- `criarDocumento` fazia findFirst + create ("Trava P0" no comentário), que é TOCTOU:
-- dois cliques no mesmo XML retornavam null nos dois findFirst e criavam DOIS
-- DocumentoCompra com a mesma chave. Cada um podia ser aprovado normalmente — são ids
-- diferentes e nenhuma guarda cruzava a chave — então a mesma nota entrava duas vezes
-- em estoque e no financeiro. Alcançável também por /documentos/manual com a chave
-- digitada.
--
-- Índice PARCIAL de propósito:
--   * `chaveNfe IS NOT NULL` — documento manual sem chave não é restrito (o Postgres já
--     trataria NULLs como distintos, mas deixamos explícito);
--   * `status <> 'descartado'` — descartar um documento e reimportar a MESMA nota é
--     fluxo legítimo, e um unique cheio bloquearia isso para sempre.
--
-- Índice parcial não é expressável no schema.prisma, por isso vai em SQL puro.
-- A aplicação captura P2002 e devolve o 409 NFE_DUPLICADA que já existia.
CREATE UNIQUE INDEX IF NOT EXISTS "DocumentoCompra_empresaId_chaveNfe_ativo_key"
  ON "DocumentoCompra" ("empresaId", "chaveNfe")
  WHERE "chaveNfe" IS NOT NULL AND status <> 'descartado';
