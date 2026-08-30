# BACKUP_AUDIT — Auditoria de Backup & Disaster Recovery

> Data: 2026-07-04 · Executada em ambiente isolado (bancos `*_dr_test` / `*_restore_test`,
> descartados ao fim). **Nenhuma melhoria foi implementada** — esta auditoria apenas prova
> (ou refuta) que um desastre pode ser recuperado, e registra os problemas encontrados.
> Régua: `[V]` verificado por execução/leitura · `[H]` hipótese.

---

## 1. Veredito executivo

| Pergunta | Resposta |
| --- | --- |
| O restore funciona? | **SIM — provado** (integridade byte-exata em contagens e somas financeiras) `[V]` |
| O backup automático está funcionando? | **NÃO — falha silenciosamente desde 28/06** `[V]` |
| Sobrevive à perda do disco da máquina? | **NÃO** (cópia externa não configurada) `[V]` |
| RPO (perda máxima de dados) de projeto | 24h (diário 03:00) |
| RPO **real medido hoje** | **8 dias** (último backup íntegro: 26/06) `[V]` |
| RTO medido (volume atual ~180KB) | backup 2,1s · restore 3–17s · **DR completo estimado < 30 min** `[V/H]` |

**Uma frase:** o mecanismo é bom e o restore está provado, mas a *operação* do backup está
quebrada e ninguém saberia — exatamente o cenário "backup como loteria".

---

## 2. Arquitetura (duas camadas independentes)

### Camada 1 — Infra (Disaster Recovery real): `scripts/backup.ps1` + `restore.ps1` `[V]`
- `pg_dump -Fc` dos **dois bancos** (`perseu` CRM + `pdv`), via Docker, para
  `backups/AAAA-MM-DD_HHmm/` + zip de `apps/api/uploads`.
- Retenção 30 dias. Cópia externa **opcional** via env `BACKUP_DIR_EXTERNO` (não definida).
- Agendado no Task Scheduler do Windows ("Perseu Backup", diário 03:00) — **registrado e ativo** `[V]`.
- Restore: `restore.ps1 -Dump <arquivo> -Banco <db> [-Teste]` — recria o banco e roda
  `pg_restore --no-owner`; `-Teste` restaura em `*_restore_test` e descarta (validação segura).

### Camada 2 — Aplicação (export por empresa): módulo `/backups` `[V]`
- `POST /backups` coleta **20 entidades operacionais** da empresa num envelope JSON
  (versão + checksum sha256), salvo no modelo `Backup` **dentro do próprio Postgres**;
  download em JSON ou ZIP. Restore (`POST /backups/importar`, master-only) cria uma
  **NOVA empresa** (não-destrutivo) com **IDs remapeados** preservando relacionamentos.
- RBAC: gerar = master/admin; importar = só master; isolamento multiempresa.

```mermaid
flowchart LR
  subgraph Camada1[Infra — DR real]
    TS[Task Scheduler 03:00] --> BK[backup.ps1]
    BK -->|pg_dump -Fc| D1[perseu.dump]
    BK -->|pg_dump -Fc| D2[pdv.dump]
    BK --> UZ[uploads.zip]
    D1 & D2 --> RS[restore.ps1 -Teste/real]
  end
  subgraph Camada2[App — export por empresa]
    API[POST /backups] --> ENV[Envelope JSON + sha256]
    ENV -->|fica no MESMO Postgres| PG[(tabela Backup)]
    ENV -->|download JSON/ZIP| USER[usuário]
    IMP[POST /backups/importar] -->|nova empresa, IDs remapeados| PG
  end
```

---

## 3. Teste de Disaster Recovery executado (evidência) `[V]`

Cenário (isolado; o banco real **não** foi tocado destrutivamente — restaurar num banco
novo prova o mesmo que "apagar e restaurar", sem risco ao ambiente de dev):

| Passo | Resultado | Tempo |
| --- | --- | --- |
| 1. Backup fresco (`backup.ps1`) | ✅ perseu.dump 182KB + pdv.dump 46KB + uploads.zip | **2,1s** |
| 2. Snapshot da fonte (14 tabelas críticas + Σ despesas + Σ receitas em centavos) | ✅ coletado | — |
| 3. Restore em banco isolado `perseu_dr_test` (`pg_restore --no-owner`) | ✅ exit=0, 46 tabelas | **3s** |
| 4. **Diff fonte × restaurado** (contagens + somas financeiras) | ✅ **IDÊNTICOS** (diff vazio) | — |
| 5. Runbook oficial `restore.ps1 -Teste` (banco do CRM) | ✅ "Backup VALIDADO" (46 tabelas) | 17,1s |
| 6. Runbook oficial `restore.ps1 -Teste` (pdv) | ✅ "Backup VALIDADO" (16 tabelas) | 1,8s |

> Os nomes acima estão atualizados para `perseu`. A execução em si é de 2026-07-04,
> quando o banco ainda se chamava `churrascaria` — a renomeação (2026-08-30) não
> altera o que foi medido: os tempos, as 46/16 tabelas e o diff vazio valem igual.
| 7. Teste app-level (`apps/api/tests/backup.test.ts`) | ✅ **5/5** (export JSON/ZIP, restore c/ remapeamento, integridade 422, RBAC, isolamento) | — |
| 8. Limpeza (drop dos bancos de teste) | ✅ | — |

Métricas de integridade comparadas (fonte = restaurado, exemplo):
`Despesa=14 · Receita=24 · ItemEstoque=47 · MovimentacaoEstoque=43 · Pedido=23 ·
AuditLog=140 · Σdesp=2.005.905.055 centavos · Σrec=18.653.870 centavos` — todas idênticas.

**RTO estimado para desastre total** (perda da máquina): instalar Docker + `docker compose
up -d` + criar DB `pdv` + `restore.ps1` ×2 + `npm ci` + subir apps ≈ **< 30 min** com o
volume atual, **desde que exista um dump acessível fora da máquina — que hoje NÃO existe**
(ver Problema P2). Cresce com o volume de dados. `[H — estimativa; não simulei máquina nova]`

---

## 4. Problemas encontrados (ordenados por severidade)

### P1 — 🔴 CRÍTICO: backup automático falhando em silêncio desde 28/06
**Evidência `[V]`:** pastas `2026-06-28_0300` e `2026-07-01_0300` existem **com 0 arquivos**
(o script criou a pasta, o `pg_dump` via Docker falhou — Docker Desktop desligado às 03:00 —
e abortou); a execução de hoje (04/07 10:02) terminou com código `-2147020576` (0x800710E0)
sem produzir nada. **Nenhum alerta em nenhum caso.** Último backup íntegro antes desta
auditoria: **26/06** → RPO real de 8 dias.
**Impacto:** a empresa acha que tem backup diário; na prática depende de a máquina + Docker
estarem ligados às 03:00, e falha não notifica ninguém.
**Recomendação (não implementada):** (a) o script escrever um marcador de sucesso/falha e
notificar em falha (e-mail/arquivo de status verificado no boot da API); (b) tarefa com
"executar assim que possível se perdida" (StartWhenAvailable); (c) monitorar idade do
último dump (> 26h ⇒ alerta).

### P2 — 🔴 ALTO: cópia única, no mesmo disco da máquina de origem
**Evidência `[V]`:** `BACKUP_DIR_EXTERNO` não definido (o próprio script avisa em amarelo);
dumps só em `.\backups\` do repositório, no mesmo disco do Postgres (volume Docker local).
**Impacto:** perda do disco/máquina = perda do banco **e** dos backups. O DR provado na
seção 3 só funciona se um dump sobreviver ao desastre.
**Recomendação:** definir `BACKUP_DIR_EXTERNO` para segundo disco/pasta sincronizada com
nuvem. É uma env, não código.

### P3 — 🟠 MÉDIO: backup app-level vive dentro do banco que ele protege
**Evidência `[V]`:** `Backup.conteudo` (JSON serializado) é uma coluna no mesmo Postgres
(`schema.prisma`). Se o banco morre, morrem os backups de empresa **não baixados**.
**Impacto:** a Camada 2 é útil para migração/clonagem/erro operacional por empresa — **não**
para DR. Ela depende da Camada 1 (ou de download manual do ZIP).
**Recomendação:** documentar essa fronteira na UI ("este backup protege contra erro
operacional; desastre é coberto pelo backup de infraestrutura") e/ou gravar cópia do
envelope em disco/objeto externo ao gerar.

### P4 — 🟠 MÉDIO: o envelope app-level NÃO inclui tudo
**Evidência `[V]`:** `ENTIDADES_BACKUP` (20 entidades) **exclui**: `DocumentoCompra`/
`ItemDocumentoCompra` (notas do Compras-motor), `VinculoProdutoFornecedor` (aprendizado de
matching), `TipoEstoque`/`Categoria` (config white-label), `EmpresaConfig`, `Alerta`,
`Transferencia`, `Descongelamento`, e registros soft-deletados (`deletedAt != null`).
**Impacto:** uma empresa restaurada pela Camada 2 **perde** o histórico de compras/NF-e, o
aprendizado do matching e a configuração de tipos de estoque — sem aviso ao usuário.
**Recomendação:** ou incluir as entidades faltantes no envelope (versão nova do formato),
ou declarar explicitamente o escopo no download e na tela.

### P5 — 🟡 BAIXO: fricções operacionais
- `restore.ps1` aborta com falso erro se invocado com redirecionamento de stream no
  PowerShell 5.1 (`NOTICE` do psql vira NativeCommandError com `$ErrorActionPreference=
  'Stop'`). Interativo funciona; automação precisa invocar sem `*>&1`. `[V — reproduzido]`
- `uploads.zip` gerado com 0 KB (diretório de uploads vazio hoje — não é falha, mas o
  script não distingue "vazio" de "falhou"). `[V]`
- A tarefa agendada roda `-ExecutionPolicy Bypass` no contexto do usuário logado; sem
  usuário logado/máquina ligada às 03:00, não roda (ver P1).

---

## 5. Procedimento DR (runbook validado)

### Cenário A — corromper/perder o banco (máquina sobrevive)
```powershell
# 1. Escolher o dump mais recente ÍNTEGRO (conferir tamanho > 0):
Get-ChildItem .\backups -Recurse -File | Sort-Object LastWriteTime -Desc | Select-Object -First 6

# 2. (Opcional, recomendado) validar sem tocar no banco real:
.\scripts\restore.ps1 -Dump .\backups\<PASTA>\perseu.dump -Banco perseu -Teste

# 3. Restaurar de verdade (SOBRESCREVE; pede confirmação digitando o nome do banco):
.\scripts\restore.ps1 -Dump .\backups\<PASTA>\perseu.dump -Banco perseu
.\scripts\restore.ps1 -Dump .\backups\<PASTA>\pdv.dump          -Banco pdv

# 4. Uploads: extrair uploads.zip de volta para apps\api\uploads
# 5. Subir os apps e validar login + uma tela de cada módulo.
```

### Cenário B — perda total da máquina
Pré-requisito: **um dump fora da máquina** (hoje inexistente — P2).
1. Nova máquina: Node 20+, Docker Desktop, clonar `OYH0/Perseu`, `npm ci`.
2. `docker compose up -d` → `docker exec perseu-postgres psql -U perseu -d perseu -c "CREATE DATABASE pdv;"`
3. Copiar os dumps salvos externamente para `.\backups\<data>\` e seguir o Cenário A (passo 3).
4. Recriar `.env` a partir de `.env.example` (segredos NÃO estão no backup — guardar
   `JWT_SECRET` etc. num cofre; trocar segredos = invalidar sessões, aceitável em DR).
5. Validar: `/health/ready` 200 · login master · contagens por amostragem.

### Cenário C — erro operacional em UMA empresa (dados apagados por engano)
Usar a Camada 2: `Backups` na UI → importar o backup da empresa → nasce
"`<Nome> (restaurado <data>)`" com os dados do snapshot (escopo do P4 se aplica).

### Rotina de verificação (recomendada, mensal)
`.\scripts\restore.ps1 -Dump <último dump> -Banco perseu -Teste` — 20 segundos que
transformam o backup de loteria em garantia.

---

## 5.1 Correções aplicadas pós-auditoria (2026-07-04, testadas por execução)

| Problema | Correção | Prova |
| --- | --- | --- |
| P1 (falha silenciosa) | `backup.ps1`: try/catch, valida dump > 0 KB, **remove pasta incompleta**, grava `backups/ultimo-status.json` (ok/erro) e sai com **exit 1** em falha | Simulação real: Postgres parado → exit 1, sem pasta órfã, status `ok:false` |
| P1 (ninguém percebe) | **`verificar-backup.ps1`** (novo): alerta se não há dump válido < 26h **ou** se o último status foi falha; exit 1; `-Popup` mostra janela | Acusou a falha simulada (exit 1) e voltou a OK após recuperação |
| P1 (03:00 perdida) | Tarefas re-registradas com **StartWhenAvailable** (execução perdida roda ao ligar) + tarefa diária de verificação 09:00 com popup | `Get-ScheduledTask`: `StartWhenAvailable=True` em ambas |
| Edge case novo | Carimbo da pasta com **segundos** (duas execuções no mesmo minuto compartilhavam pasta; a limpeza de uma falha apagaria o backup bom) | Pasta `2026-07-04_104448` |
| P2 (cópia única) | Mecanismo pronto: `registrar-backup-diario.ps1 -BackupDirExterno "<destino>"` persiste a env do usuário. **Destino pendente de decisão de hospedagem** | Aviso amarelo em toda execução até definir |

P3/P4 (backup app-level dentro do Postgres; escopo do envelope) e a verificação automática
de restore diário permanecem no roadmap — não corrigidos nesta rodada.

## 6. O que esta auditoria NÃO cobriu
- Simulação real de máquina nova (Cenário B executado apenas como derivação lógica do A).
- Restore com volume de produção (dumps atuais têm ~180KB; tempos crescerão).
- Backup/restore do Redis (filas BullMQ: perda aceitável — eventos são re-publicáveis via
  backfill `/admin/sync/pdv` — mas não testado). `[H]`
- Conteúdo de `uploads/` populado (hoje vazio).
