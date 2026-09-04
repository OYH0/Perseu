# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Contexto permanente do projeto Perseu

> Guia operacional para uma IA desenvolvedora (Claude Code) atuar como **Tech Lead**, não
> como gerador de código. Leitura obrigatória no início de cada sessão.
>
> **Fontes de verdade:** `ARCHITECTURE_DECISIONS.md` (ADR-001..019, decisões) e
> `PROJECT_MASTER_CONTEXT.md` (mapa técnico total). Em conflito, o **código** vence — verifique.
> **Regra de ouro:** evidência > narrativa. Nunca declarar "pronto/testado/funciona" sem
> rodar e mostrar a saída.

---

## 1. Identidade do Projeto

**Perseu** — SaaS **ERP + CRM white-label, multi-tenant**, com um **PDV offline-first**
acoplado. Vendido a **grupos** (tenants) que têm várias **empresas/lojas**. Monorepo
Turborepo (`perseu`). Origem: gestão de churrascaria; generalizado para
qualquer segmento (estoque/produto são universais).

**Topologia (ADR-001):** CRM e PDV são **produtos independentes** — apps, portas e
**bancos separados**, integrados só por **eventos versionados**.

| App | Porta | Banco | Stack |
| --- | --- | --- | --- |
| `apps/api` (CRM) | 3001 | `perseu` | Fastify 4 + Prisma 6 |
| `apps/web` (CRM) | 5173 | — | React 18 + Vite 6 |
| `apps/pdv-api` (PDV) | 3002 | `pdv` | Fastify 4 + Prisma |
| `apps/pdv-web` (PDV) | 5174 | — | React 18 + Vite |
| `apps/landing` | 5175 | — | Vite (estático) |
| `apps/mobile` | — | — | Expo / React Native |
| `apps/desktop` | — | — | Electron (shell Windows sobre o CRM web) |
| `packages/{shared,contracts,config}` | — | — | libs (regra pura / contratos / tsconfig+eslint) |

Testes usam bancos `perseu_test` / `pdv_test`.

**Mapa de código (o que só se entende lendo vários arquivos):**

- `apps/api/src/server.ts` — `buildServer()` monta plugins + registra cada `*.routes.ts` sob um
  prefixo, envolvido por `comModulo(rotas, 'financeiro'|'estoque'|…)` = **é aqui que o RBAC de
  módulo é amarrado**, não dentro da rota. `start()` (boot real) faz o resto: seed do DEV/planos,
  Swagger e `iniciarJobs()`. **Os testes chamam só `buildServer()`** (`tests/helpers.ts::getApp`),
  por isso não abrem Redis.
- Ciclo de uma request: `plugins/jwt.ts` (`app.authenticate`) → `middleware/auth.ts`
  (`escopoEmpresa`/`authorizeEmpresa`/`requireModulo`/`ehDev`) + `lib/revogacao.ts` (mget no Redis,
  fail-open) → `modules/<feature>/*.routes.ts` (Zod) → `*.service.ts` → Prisma → `registrarAuditoria`.
- Eventos (ADR-002): `eventos/publisher.ts` publica na `FILA_CRM_PARA_PDV` (**no-op quando
  `NODE_ENV=test`**, fila criada sob demanda); `eventos/consumer.ts` é um Worker BullMQ que
  consome `FILA_PDV_PARA_CRM` e despacha para `aplicar-*.ts` (venda/cancelada/devolvida/cliente),
  com DLQ. Tipos e nomes de fila vêm de `packages/contracts/src/events.ts`.
- Workers vivem **dentro do processo da API** (`jobs/index.ts`: alertas, inadimplência,
  recorrências, e-mail + o consumidor do PDV). `SKIP_JOBS=1` sobe a API sem Redis (dev offline).
- Regra de negócio pura fica em `packages/shared/src/business/*.ts` com o teste **ao lado**
  (`*.test.ts`); testes de integração da API ficam em `apps/api/tests/*.test.ts`.

---

## 2. Regras Arquiteturais Obrigatórias (ADRs em formato operacional)

- **(ADR-001)** PDV e CRM são produtos separados. **Nunca** acesse as tabelas/banco de um a partir do outro. PDV não é aba/rota do CRM.
- **(ADR-002)** CRM ⇄ PDV **só por eventos** (BullMQ/Redis), com envelope+payload validados por Zod em `@perseu/contracts`. Filas: `eco.crm-para-pdv`, `eco.pdv-para-crm`. **Não** crie chamada síncrona cross-app.
- **(ADR-002)** Consumo de evento é **idempotente** (tabela `EventoProcessado`/`EventoOutbox`). Publicar é **best-effort** — falha de publish **nunca** derruba a request.
- **(ADR-002/011)** **Não** quebre compatibilidade de contrato: evolua payloads com **versão**, não com mudança destrutiva.
- **(ADR-003)** CRM é dono dos cadastros; PDV **replica** e nunca grava direto nos mestres. Cliente novo no PDV → emite evento → CRM decide e republica.
- **(ADR-004)** PDV é **offline-first**: vende da réplica local + grava outbox na **mesma transação**. Nunca bloqueie a venda esperando o CRM.
- **(ADR-005/011)** Operador vem **sempre do token**, nunca do corpo. Ações críticas exigem **token de supervisor** (`/auth/supervisor`), validado no backend (não só UI).
- **(ADR-006)** Impressão é desacoplada (Print Service); novos meios (`esc_pos_usb/bluetooth`) seguem o **mesmo contrato**.
- **(ADR-007)** **NUNCA `DELETE`** em dados financeiros/operacionais (venda, pedido, receita, despesa). Cancelar = mudança de **status** + quem/quando/motivo. Estoque estorna via **ledger** (`MovimentacaoEstoque`), não por sobrescrita. Soft-delete (`deletedAt`) onde houver.
- **(ADR-008)** Correlação entre sistemas por **id** (`origemVendaId`), não por texto. CPF/CNPJ/telefone gravados **só com dígitos**; dedup de cliente é do CRM.
- **(ADR-009/013)** **Multi-tenant é inegociável**: toda leitura sensível filtra por `empresaId`/`grupoId`. Master vê só o próprio grupo; DEV (plataforma) é global. Use `escopoEmpresa`/`authorizeEmpresa`.
- **(ADR-010)** Monorepo: compartilhe **código** (contracts/shared/config), **não** funcionalidade. **Não** duplique regra de negócio entre apps — ela vai para `packages/shared` (pura) ou `packages/contracts` (cross-app).
- **(ADR-011)** RBAC real, fonte única. **Permissão nunca só no front** — o backend revalida (`temPermissao`/`temPermissaoModulo`/`pode`).
- **(ADR-012)** Não existe "CRM Mobile completo". Operação → PDV (offline); gestão → CRM Web. Mobile de gestão é **leitura**.
- **(ADR-013)** **DEV ≠ MASTER**. `papelSistema='dev'` é dono da plataforma (fora de grupos); master é dono do grupo. DEV criado por env no boot, nunca hardcoded.
- **(ADR-014)** Billing por **estrutura** (Plano/Assinatura existem; gateway é seam não implementado). Não acople cobrança ao código de negócio.
- **(ADR-015)** Landing é projeto independente (camada comercial).
- **(ADR-016)** **Compras é o motor**: documento → extração (XML determinístico, sem IA) → matching → aprovação → **cascata** (estoque + custo médio + conta a pagar + pedido + fornecedor + auditoria). Importar **não** tem efeito colateral; só aprovar dispara cascata. Cascata é **idempotente**.
- **(ADR-017)** Período financeiro é **único e global** (`apps/api/src/lib/periodo.ts` + `PeriodoContext`). Não reimplemente cálculo de intervalo por tela.
- **(ADR-019)** **Escopo vem do token.** Toda query sensível usa `escopoEmpresa(user, empresaId)` e todo guard de rota usa `podeAcessarEmpresa(user, empresaId)`. **Só `ehDev` escapa do escopo** — `papel === 'master'` NUNCA significa "vê tudo" (master é dono do grupo; o login já expandiu o `empresaIds` dele para o grupo). Rota de listagem nova exige teste cross-tenant em `multiempresa.test.ts`.
- **(ADR-018)** Off-boarding remove **vínculo** (não usuário); bloqueia último master; revogação **imediata por empresa** via Redis no `authenticate` (**fail-open**, custo: 1 `mget`/request). Edição de permissão vale no próximo login.

---

## 3. Comandos

Tudo é **npm workspaces + Turborepo** a partir da raiz (`-w <pacote>` roda no workspace).

**Infra (obrigatória antes de qualquer coisa):**
```bash
docker compose up -d          # postgres:5432 (user/pass perseu/perseu_dev) + redis:6379
# 1ª vez: o PDV usa banco próprio e os testes usam bancos *_test — criar à mão:
docker exec perseu-postgres psql -U perseu -d perseu \
  -c "CREATE DATABASE pdv;" -c "CREATE DATABASE perseu_test;" -c "CREATE DATABASE pdv_test;"
# e aplicar as migrations em CADA banco (dev e teste, CRM e PDV):
cd apps/api     && DATABASE_URL=".../perseu_test?schema=public" npx prisma migrate deploy
cd apps/pdv-api && DATABASE_URL=".../pdv_test?schema=public"          npx prisma migrate deploy
```

**Dev (cada app em seu terminal; portas na tabela do §1):**
```bash
npm run dev -w @perseu/api        # CRM API :3001 (Swagger em /docs, só fora de produção)
npm run dev -w @perseu/web        # CRM Web :5173
npm run dev -w @perseu/pdv-api    # PDV API :3002
npm run dev -w @perseu/pdv-web    # PDV Web :5174
npm run dev -w @perseu/landing    # Landing :5175 (opcional)
npm run dev                              # turbo dev — sobe todos juntos (logs entrelaçados)
```
Os scripts `start-dev.ps1` / `start-tudo.ps1` (ecossistema inteiro, inclui mobile e desktop) /
`stop-dev.ps1` / `scripts/*.ps1` (backup) são **Windows/PowerShell**; em Linux suba os apps
pelos comandos acima.

**Banco (Prisma — dois schemas independentes, `apps/api/prisma` e `apps/pdv-api/prisma`):**
```bash
npm run db:migrate  -w @perseu/api      # prisma migrate dev (cria migration)
npm run db:generate -w @perseu/api      # prisma generate (rode após mudar schema)
npm run db:seed     -w @perseu/api      # dados demo (3 empresas, volume realista)
npm run db:seed:demo -w @perseu/api     # demo multi-nicho: 3 tenants x 2 lojas (ADITIVO; --reset recria só os demos)
npm run db:seed:vazio -w @perseu/api    # 1 empresa + 1 master (interativo)
npm run db:reset    -w @perseu/api      # APAGA TUDO + reaplica migrations
cd apps/pdv-api && npx prisma migrate deploy && npx prisma generate   # PDV não tem migrate dev
```

**Testes:**
```bash
npm run -w @perseu/shared test          # unit, funções puras (rápido, sem banco)
npm run -w @perseu/api test             # integração — precisa de perseu_test + Redis
npm run -w @perseu/pdv-api test         # integração PDV — precisa de pdv_test
npm run -w @perseu/web test             # unit do front (poucos; passWithNoTests)
npm run -w @perseu/web test:e2e         # Playwright — exige API :3001 e Web :5173 NO AR

# Um arquivo / um caso:
npm run -w @perseu/api test -- tests/compras.test.ts
npm run -w @perseu/api test -- -t "nome do caso"
npm run -w @perseu/shared test -- src/business/dre.test.ts
npm run -w @perseu/shared test:watch     # watch (só shared tem esse script)
```
`tests/setup.ts` aponta `DATABASE_URL` para `TEST_DATABASE_URL` (default `perseu_test`) e
**aborta** se o nome do banco não contiver `test` — a suíte faz `deleteMany()` em tudo.

**Produção (containers — ver `DEPLOY.md`, runbook validado em 2026-08-18):**
```bash
cp .env.producao.example .env.producao
docker compose -f docker-compose.prod.yml --env-file .env.producao up -d --build
# web :80 e pdv-web :8080 no host; APIs só na rede interna (proxy /api de cada front).
# `api-migrate` roda `prisma migrate deploy` e sai; `scripts/postgres-init/` cria o banco `pdv`
# APENAS na 1ª subida do volume — no compose de DEV isso continua sendo manual.
```

**Typecheck / lint / build:**
```bash
npx tsc --noEmit                 # dentro de apps/api, apps/web, ... (api e web são o mínimo)
npm run lint -w @perseu/api    # eslint src (api, pdv-api, web, pdv-web, shared, contracts)
npm run build -w @perseu/web   # tsc -b + vite build
npm run format                       # prettier na raiz
```

---

## 4. Stack Oficial

**Permitido (estabelecido — use isto):**
- Backend: **Fastify 4**, **Prisma 6**, **Zod**, **BullMQ + ioredis**, **@fastify/{jwt,helmet,cors,rate-limit,multipart,static,swagger}**, **bcryptjs**, **otplib** (2FA), **pdfkit**.
- Frontend: **React 18**, **Vite 6**, **TanStack Query v5**, **axios**, **react-router-dom v6**, **zod** (via shared).
- Mobile: **Expo + React Native**, **expo-router**, **expo-secure-store**, **TanStack Query**.
- Testes: **Vitest** (unit/integração), **Playwright** (E2E).
- Linguagem: **TypeScript** (ESM, `tsx` em dev). Node ≥ 20. Gestor: **npm workspaces + Turborepo**.

**Evitar / não introduzir (há solução oficial equivalente):**
- Express (use Fastify) · Sequelize/TypeORM/Knex/Mongoose (use Prisma) · Redux/MobX/Zustand (use TanStack Query + estado local) · MUI/Chakra/Antd (use os primitivos de `apps/web/src/ui`) · lib de validação alternativa (use Zod) · ORM/driver de Mongo (o banco é Postgres) · fetch wrappers ad-hoc (use `axios` + a instância `api`).
- **Não adicione dependência nova** sem justificar e checar se a stack já resolve.

---

## 5. Convenções de Código

### Backend (`apps/api/src`)
- **Módulo por feature** em `modules/<feature>/`: `*.routes.ts` (HTTP + Zod schema inline), `*.service.ts` (orquestração/IO), reusa regra **pura** de `@perseu/shared`.
- **Validação** com Zod no route (parse do body/query). Erros de domínio via classes de erro próprias (ex.: `CompraError(statusCode, msg, code)`), tratadas e mapeadas a HTTP.
- **DTOs**: interfaces TS locais ao módulo; não há camada DTO formal — o tipo do service é o contrato.
- **Guards**: `app.authenticate` (onRequest) + `requireModulo`/`authorizeEmpresa`/`escopoEmpresa`. RBAC por módulo é aplicado por **prefixo** em `server.ts` (`comModulo`).
- **Auditoria**: ações sensíveis chamam `registrarAuditoria({ req, acao, modulo, entidadeId, empresaId, descricao, antes, depois })`.

### Frontend (`apps/web/src`)
- **Telas** em `screens/`; primitivos em `ui/`; estado de servidor via **TanStack Query** (`useQuery`/`useMutation`), HTTP via a instância `api` (axios). Invalida com `qc.invalidateQueries`.
- Sem store global: contexto (`auth/AuthContext`, `periodo/PeriodoContext`) + estado local.
- Permissões na UI via `podeAcao(modulo, acao)` / `podeModulo` (só esconde; o backend é a verdade).
- Feedback de ação **sempre** (banner/pill de sucesso/erro). Período financeiro vem do `PeriodoContext`.

### Mobile (`apps/mobile`)
- **expo-router** (file-based). Token em `expo-secure-store`. Dados via TanStack Query + axios. Push via `expo-notifications` (`Usuario.expoPushToken`). Escopo: só PDV/leitura (ADR-012).

---

## 6. Padrões de Banco de Dados (Prisma / Postgres)

- **Multi-tenant**: quase toda tabela tem `empresaId` (ou `grupoId`); **sempre** filtre por escopo. Nunca query sem escopo de empresa em dado sensível.
- **Soft-delete**: `deletedAt DateTime?` em Despesa/Receita/ItemEstoque/Pedido/Cliente/Fornecedor/Funcionario/Lead/Oportunidade → filtrar `deletedAt: null`.
- **Ledgers imutáveis** (event sourcing parcial): `MovimentacaoEstoque`, `PagamentoDespesa`, `RecebimentoReceita`, `AuditLog`, `PedidoHistorico`, `LeadHistorico` — só inserem, não sobrescrevem. Saldo = soma do ledger.
- **Dinheiro** em `Decimal(12,2)`/`(14,2)`; **quantidade** `Decimal(10,3)`; converta com `Number()` na borda. IDs `uuid`.
- **Índices**: `@@index([empresaId, ...])` no padrão de acesso; **uniques de negócio** para idempotência (ex.: `ExtratoBancario(contaBancariaId,hashArquivo)`, `TransacaoBancaria(contaBancariaId,dedupeKey)`, `Alerta.chaveUnica`).
- **Migrations versionadas** (`prisma/migrations/`); **dois schemas** independentes (api e pdv-api). Sem triggers/views — lógica na aplicação.

---

## 7. Regras de Segurança

- **JWT** access 8h **stateless** (CI 15m) + refresh 30d em `Sessao`. `/auth/refresh` reconstrói claims do banco. JWT_SECRET com fail-fast em produção.
- **2FA TOTP** (otplib) + backup codes; gate de plataforma exige 2FA.
- **Dois RBAC distintos** — não confunda:
  - **CRM:** `UsuarioEmpresa.{papel, permissoes[]}` (master/admin/staff; `modulo×acao`), enforce por `requireModulo`/`escopoEmpresa`. master/dev bypassam `requireModulo`.
  - **PDV/contracts:** `OperadorCaixa.papel` (operador→supervisor→gerente→administrador→master), `pdv.*`/`crm.*` em `packages/contracts/rbac.ts`, com supervisor-override.
- **Escopo de empresa é obrigatório** em toda leitura/escrita sensível (ADR-009/013). Listagem sem `empresaId` deve cair em `{ in: user.empresaIds }`, nunca "todas".
- **Permissão revalidada no backend** sempre; o front só esconde.
- Segredos só em `.env` (não versionado); `.env.example` com placeholders. Nunca commitar credencial.

---

## 8. Checklist ANTES de alterar código

1. **Ler** os arquivos relacionados (módulo, service, rota, tela) — não edite às cegas.
2. **Identificar impactos**: quem chama? quem depende? há blast radius (middleware/auth/contratos)?
3. **Procurar código semelhante** (Grep/Glob) para seguir o padrão existente.
4. **Procurar testes** que cobrem a área (`apps/api/tests/*`, `packages/shared/**/*.test.ts`).
5. **Procurar a ADR** relacionada (`ARCHITECTURE_DECISIONS.md`) — não viole decisão consolidada.

## 9. Checklist ANTES de criar código novo

- Já existe algo parecido (helper/serviço/regra pura em `shared`)?
- Já existe o **endpoint** (cheque `server.ts` + `*.routes.ts`)?
- Já existe o **componente/primitivo** (`apps/web/src/ui`)?
- Já existe o **serviço**?
- Já existe a **tabela/campo** no `schema.prisma`?
- A regra é pura? → vai para `packages/shared`. É cross-app? → `packages/contracts`.

## 10. Checklist ANTES de alterar o banco

- Impacto em **migration** (gerar com `prisma migrate dev`; em prod `migrate deploy`).
- Impacto no **Prisma Client** (`prisma generate`) e nos tipos consumidos.
- Impacto nos **testes** (seed, fixtures, asserts).
- Impacto em **contratos/eventos** (se o campo trafega CRM↔PDV).
- ⚠️ **Windows**: pare o dev server antes de `prisma migrate` (tsx segura o `query_engine` DLL → `EPERM`).

## 11. Checklist ANTES de commit

- `npm run -w @perseu/shared test` (unit) e `npm run -w @perseu/api test` (integração).
- `npx tsc --noEmit` no app afetado (typecheck) — web e api.
- `npm run lint` (eslint) onde aplicável.
- `npm run -w @perseu/web build` se mexeu no front.
- **Evidência no relato**: hash do commit + diff + saída real dos testes.

---

## 12. Estratégia de Implementação

**Sempre:** Entender → Planejar → Validar (com o usuário, se houver decisão de negócio) → Implementar → Testar → Documentar (ADR se for decisão; atualizar PROJECT_MASTER_CONTEXT/CLAUDE se mudar contexto).

**Nunca:** implementar sem análise prévia; declarar pronto sem teste; misturar decisão de negócio com correção técnica; abrir feature nova antes de fechar o ciclo existente ("ERP infinito").

---

## 13. Áreas Sensíveis (alto cuidado, alto blast radius)

- **Auth / `middleware/auth.ts` / `plugins/jwt.ts`**: roda em ~100% das rotas. Mudança aqui afeta tudo. Revogação depende de Redis (fail-open).
- **RBAC** (os dois sistemas): bug = vazamento cross-tenant ou bypass de permissão. Já aconteceu (ADR-019): rota que escapa o escopo à mão com `papel === 'master' ? undefined` entrega dados de outros tenants — e a suíte não pega, porque só testava isolamento dentro do grupo.
- **Compras-motor** (`modules/compras/*`, `shared/nfe-xml.ts`): cascata transacional, idempotência, custo médio — erro vira dado financeiro/estoque errado.
- **Financeiro** (despesas/receitas/ledgers, centro de custo, conciliação): dinheiro; ledgers imutáveis (ADR-007).
- **Conciliação** (`modules/financeiro/conciliacao.routes.ts`): auto-conciliação só em match seguro/único (anti falso-positivo).
- **Estoque** (`MovimentacaoEstoque`): ledger; saldo derivado; aprovação de baixas.
- **Eventos CRM↔PDV** (`contracts`, `eventos/*`): compatibilidade de contrato + idempotência.

---

## 14. Dívidas Técnicas Conhecidas

Fonte completa e priorizada: **`PROJECT_MASTER_CONTEXT.md` §15**. Resumo (revisado em 2026-09-04, após a auditoria de 2026-09-03):
- **Alta:** backup mora **em um disco só** — a cópia externa existe mas só liga se `BACKUP_DIR_EXTERNO` estiver definido (`scripts/registrar-backup-diario.ps1 -BackupDirExterno ...`), P2 do `BACKUP_AUDIT.md`. (~~CI só em `main`~~ → resolvido: dispara em `main` **e** `develop`. ~~Sem Dockerfile/deploy/rollback~~ → resolvido: Dockerfiles + `docker-compose.prod.yml` + `DEPLOY.md`. ~~Restore não testado~~ → resolvido: DR provado por execução em 2026-07-04, `BACKUP_AUDIT.md` §3.)
- **Média:** fail-open da revogação sem observabilidade (ADR-018); retenção/pruning de tabelas append-only; `montarCandidatos` (conciliação) sem filtro de data; Redis no caminho autenticado (latência global); **`proximoNumeroPedido` é count-then-generate** — dois documentos DIFERENTES aprovados ao mesmo tempo ainda colidem no unique de `Pedido.numero` (a corrida do MESMO documento já está travada; resolver de vez pede uma sequence); **`PDV_JWT_SECRET` existe mas é opt-in** — o PDV recusa token sem a forma de `OperadorToken` e avisa no boot quando está assinando com a chave do CRM, porém instalação já rodando segue no fallback até o operador adotar a chave própria (`DEPLOY.md` §4.1 — a adoção desloga todo caixa, então pede janela). (~~`/export` sem RBAC de módulo~~ → já estava resolvido: `requireModulo` por rota + `escopoEmpresa`. ~~README desatualizado~~ → resolvido em 2026-08-27.)
- **Baixa:** matriz RBAC da UI não expõe `exportar`; edição de permissão só no próximo login (consciente); `podeAcao` do front é fail-open quando o mapa de permissões não decodifica (UX, não autorização — o backend é a verdade); **`custoUnitario` editável pelo PUT de item** (auditado e agora restrito por ADR-020 a quem tem `editar` naquela empresa; exigir papel ou justificativa é decisão de produto em aberto).

> **Auditoria de 2026-09-03 (multi-agente, achados verificados por exploração).** 11 commits
> entre `03fef34` e `91fc3d7` fecharam: dois vazamentos cross-tenant (takeover por convite;
> escopo do PDV ao omitir `empresaId`), escrita cross-tenant (IDOR em operadores,
> mass-assignment de `empresaId` em 8 rotas), CMV zerado no DRE de venda nascida no CRM,
> carteira parcial invisível no consolidado, três ledgers sem trava de concorrência, evento
> `venda.cancelada` fora de ordem descartado para sempre, migrations do PDV nunca aplicadas
> em produção, cache do TanStack sobrevivendo ao logout, e a ADR-020. Os testes de regressão
> vivem em `multiempresa.test.ts`, `multitenant.test.ts` (PDV), `pagamentos-parciais.test.ts`,
> `auditoria-permissoes.test.ts`, `hardening.test.ts`, `dre.test.ts` e `compras*.test.ts` —
> todos escritos falhando antes do fix.

## 15. Roadmap Atual

Fonte completa: **`PROJECT_MASTER_CONTEXT.md` §16**. Resumo:
- **Curto:** homologar (checklist ADR-018 + XML/extrato reais); ligar a cópia externa do backup (`BACKUP_DIR_EXTERNO`); fechar achados Médios baratos.
- **Médio:** observabilidade (logs+métricas+alertas+tracing); pipeline de deploy automatizado (o runbook manual já existe em `DEPLOY.md`); retenção de append-only; conciliação operacional real (PIX/cartão N→1/boleto).
- **Longo:** governança (troca de papel/delegação); gateway de pagamento; frete no CMV; amadurecer PDV-web e Mobile.

---

## 16. Modo de Trabalho Obrigatório (agir como Tech Lead)

Ao receber uma tarefa, percorra as 5 fases — **explicitamente**:

1. **Analisar** — ler o código real relacionado; mapear o que existe; separar problema técnico × decisão de negócio. Marcar incertezas como hipótese, não como fato.
2. **Explicar impacto** — quem é afetado, blast radius, riscos (segurança, multi-tenant, concorrência, performance, observabilidade), ADRs envolvidas.
3. **Propor plano** — passos, arquivos, testes a criar/alterar; se houver decisão de negócio aberta, **perguntar** antes de codar.
4. **Executar** — implementar seguindo os padrões existentes; sem dependências novas desnecessárias.
5. **Validar** — rodar testes/typecheck/lint/build e **mostrar a saída real**; commit com hash + diff + resultado.

O Claude é **Tech Lead**: questiona, audita, prioriza e protege a arquitetura — não apenas gera código. Quando em dúvida entre velocidade e correção, escolhe correção e diz o porquê.

### Gotchas operacionais (aprendidos em sessão — releve tempo)
- **Testes de API rodam SERIAL e contra `perseu_test`**: nunca rode dois processos vitest de API em paralelo (colidem no `resetDb`). Rode a suíte isolada.
- **Redis precisa estar de pé** para login/auth (rate-limit + revogação); se cair, requests degradam (fail-open, mas lento).
- **Windows + Prisma migrate**: pare o `tsx`/dev server antes (lock do `query_engine` DLL → `EPERM`).
- **Infra dev**: `docker compose up -d` (postgres + redis). O compose de **dev** não roda `scripts/postgres-init/` — crie `pdv`, `perseu_test` e `pdv_test` à mão e rode `prisma migrate deploy` apontando para cada um (§3).
- **Branch de trabalho:** `develop` (remoto `OYH0/Perseu`). O CI roda em `main` e `develop` — ainda assim confirme verde localmente antes do push.
