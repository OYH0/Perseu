# CLAUDE.md — Contexto permanente do projeto Perseu

> Guia operacional para uma IA desenvolvedora (Claude Code) atuar como **Tech Lead**, não
> como gerador de código. Leitura obrigatória no início de cada sessão.
>
> **Fontes de verdade:** `ARCHITECTURE_DECISIONS.md` (ADR-001..018, decisões) e
> `PROJECT_MASTER_CONTEXT.md` (mapa técnico total). Em conflito, o **código** vence — verifique.
> **Regra de ouro:** evidência > narrativa. Nunca declarar "pronto/testado/funciona" sem
> rodar e mostrar a saída.

---

## 1. Identidade do Projeto

**Perseu** — SaaS **ERP + CRM white-label, multi-tenant**, com um **PDV offline-first**
acoplado. Vendido a **grupos** (tenants) que têm várias **empresas/lojas**. Monorepo
Turborepo (`churrascaria-system`). Origem: gestão de churrascaria; generalizado para
qualquer segmento (estoque/produto são universais).

**Topologia (ADR-001):** CRM e PDV são **produtos independentes** — apps, portas e
**bancos separados**, integrados só por **eventos versionados**.

| App | Porta | Banco | Stack |
| --- | --- | --- | --- |
| `apps/api` (CRM) | 3001 | `churrascaria` | Fastify 4 + Prisma 6 |
| `apps/web` (CRM) | 5173 | — | React 18 + Vite 6 |
| `apps/pdv-api` (PDV) | 3002 | `pdv` | Fastify 4 + Prisma |
| `apps/pdv-web` (PDV) | 5174 | — | React 18 + Vite |
| `apps/landing` | 5175 | — | Vite (estático) |
| `apps/mobile` | — | — | Expo / React Native |
| `packages/{shared,contracts,config}` | — | — | libs (ui é vestigial) |

Testes usam bancos `churrascaria_test` / `pdv_test`.

---

## 2. Regras Arquiteturais Obrigatórias (ADRs em formato operacional)

- **(ADR-001)** PDV e CRM são produtos separados. **Nunca** acesse as tabelas/banco de um a partir do outro. PDV não é aba/rota do CRM.
- **(ADR-002)** CRM ⇄ PDV **só por eventos** (BullMQ/Redis), com envelope+payload validados por Zod em `@churrascaria/contracts`. Filas: `eco.crm-para-pdv`, `eco.pdv-para-crm`. **Não** crie chamada síncrona cross-app.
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
- **(ADR-018)** Off-boarding remove **vínculo** (não usuário); bloqueia último master; revogação **imediata por empresa** via Redis no `authenticate` (**fail-open**, custo: 1 `mget`/request). Edição de permissão vale no próximo login.

---

## 3. Stack Oficial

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

## 4. Convenções de Código

### Backend (`apps/api/src`)
- **Módulo por feature** em `modules/<feature>/`: `*.routes.ts` (HTTP + Zod schema inline), `*.service.ts` (orquestração/IO), reusa regra **pura** de `@churrascaria/shared`.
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

## 5. Padrões de Banco de Dados (Prisma / Postgres)

- **Multi-tenant**: quase toda tabela tem `empresaId` (ou `grupoId`); **sempre** filtre por escopo. Nunca query sem escopo de empresa em dado sensível.
- **Soft-delete**: `deletedAt DateTime?` em Despesa/Receita/ItemEstoque/Pedido/Cliente/Fornecedor/Funcionario/Lead/Oportunidade → filtrar `deletedAt: null`.
- **Ledgers imutáveis** (event sourcing parcial): `MovimentacaoEstoque`, `PagamentoDespesa`, `RecebimentoReceita`, `AuditLog`, `PedidoHistorico`, `LeadHistorico` — só inserem, não sobrescrevem. Saldo = soma do ledger.
- **Dinheiro** em `Decimal(12,2)`/`(14,2)`; **quantidade** `Decimal(10,3)`; converta com `Number()` na borda. IDs `uuid`.
- **Índices**: `@@index([empresaId, ...])` no padrão de acesso; **uniques de negócio** para idempotência (ex.: `ExtratoBancario(contaBancariaId,hashArquivo)`, `TransacaoBancaria(contaBancariaId,dedupeKey)`, `Alerta.chaveUnica`).
- **Migrations versionadas** (`prisma/migrations/`); **dois schemas** independentes (api e pdv-api). Sem triggers/views — lógica na aplicação.

---

## 6. Regras de Segurança

- **JWT** access 8h **stateless** (CI 15m) + refresh 30d em `Sessao`. `/auth/refresh` reconstrói claims do banco. JWT_SECRET com fail-fast em produção.
- **2FA TOTP** (otplib) + backup codes; gate de plataforma exige 2FA.
- **Dois RBAC distintos** — não confunda:
  - **CRM:** `UsuarioEmpresa.{papel, permissoes[]}` (master/admin/staff; `modulo×acao`), enforce por `requireModulo`/`escopoEmpresa`. master/dev bypassam `requireModulo`.
  - **PDV/contracts:** `OperadorCaixa.papel` (operador→supervisor→gerente→administrador→master), `pdv.*`/`crm.*` em `packages/contracts/rbac.ts`, com supervisor-override.
- **Escopo de empresa é obrigatório** em toda leitura/escrita sensível (ADR-009/013). Listagem sem `empresaId` deve cair em `{ in: user.empresaIds }`, nunca "todas".
- **Permissão revalidada no backend** sempre; o front só esconde.
- Segredos só em `.env` (não versionado); `.env.example` com placeholders. Nunca commitar credencial.

---

## 7. Checklist ANTES de alterar código

1. **Ler** os arquivos relacionados (módulo, service, rota, tela) — não edite às cegas.
2. **Identificar impactos**: quem chama? quem depende? há blast radius (middleware/auth/contratos)?
3. **Procurar código semelhante** (Grep/Glob) para seguir o padrão existente.
4. **Procurar testes** que cobrem a área (`apps/api/tests/*`, `packages/shared/**/*.test.ts`).
5. **Procurar a ADR** relacionada (`ARCHITECTURE_DECISIONS.md`) — não viole decisão consolidada.

## 8. Checklist ANTES de criar código novo

- Já existe algo parecido (helper/serviço/regra pura em `shared`)?
- Já existe o **endpoint** (cheque `server.ts` + `*.routes.ts`)?
- Já existe o **componente/primitivo** (`apps/web/src/ui`)?
- Já existe o **serviço**?
- Já existe a **tabela/campo** no `schema.prisma`?
- A regra é pura? → vai para `packages/shared`. É cross-app? → `packages/contracts`.

## 9. Checklist ANTES de alterar o banco

- Impacto em **migration** (gerar com `prisma migrate dev`; em prod `migrate deploy`).
- Impacto no **Prisma Client** (`prisma generate`) e nos tipos consumidos.
- Impacto nos **testes** (seed, fixtures, asserts).
- Impacto em **contratos/eventos** (se o campo trafega CRM↔PDV).
- ⚠️ **Windows**: pare o dev server antes de `prisma migrate` (tsx segura o `query_engine` DLL → `EPERM`).

## 10. Checklist ANTES de commit

- `npm run -w @churrascaria/shared test` (unit) e `npm run -w @churrascaria/api test` (integração).
- `npx tsc --noEmit` no app afetado (typecheck) — web e api.
- `npm run lint` (eslint) onde aplicável.
- `npm run -w @churrascaria/web build` se mexeu no front.
- **Evidência no relato**: hash do commit + diff + saída real dos testes.

---

## 11. Estratégia de Implementação

**Sempre:** Entender → Planejar → Validar (com o usuário, se houver decisão de negócio) → Implementar → Testar → Documentar (ADR se for decisão; atualizar PROJECT_MASTER_CONTEXT/CLAUDE se mudar contexto).

**Nunca:** implementar sem análise prévia; declarar pronto sem teste; misturar decisão de negócio com correção técnica; abrir feature nova antes de fechar o ciclo existente ("ERP infinito").

---

## 12. Áreas Sensíveis (alto cuidado, alto blast radius)

- **Auth / `middleware/auth.ts` / `plugins/jwt.ts`**: roda em ~100% das rotas. Mudança aqui afeta tudo. Revogação depende de Redis (fail-open).
- **RBAC** (os dois sistemas): bug = vazamento cross-tenant ou bypass de permissão.
- **Compras-motor** (`modules/compras/*`, `shared/nfe-xml.ts`): cascata transacional, idempotência, custo médio — erro vira dado financeiro/estoque errado.
- **Financeiro** (despesas/receitas/ledgers, centro de custo, conciliação): dinheiro; ledgers imutáveis (ADR-007).
- **Conciliação** (`modules/financeiro/conciliacao.routes.ts`): auto-conciliação só em match seguro/único (anti falso-positivo).
- **Estoque** (`MovimentacaoEstoque`): ledger; saldo derivado; aprovação de baixas.
- **Eventos CRM↔PDV** (`contracts`, `eventos/*`): compatibilidade de contrato + idempotência.

---

## 13. Dívidas Técnicas Conhecidas

Fonte completa e priorizada: **`PROJECT_MASTER_CONTEXT.md` §15**. Resumo:
- **Alta:** CI dispara só em `main` (trabalho é em `develop` → não roda CI); sem Dockerfile/deploy/rollback dos apps; restore de backup não comprovadamente testado.
- **Média:** `/export` sem RBAC de módulo (bypass intra-tenant de financeiro); fail-open da revogação sem observabilidade (ADR-018); retenção/pruning de tabelas append-only; `montarCandidatos` (conciliação) sem filtro de data; Redis no caminho autenticado (latência global); README com contagens de teste desatualizadas + referência órfã a `spec-driven-system.md`; `packages/ui` sem `package.json` (vestigial).
- **Baixa:** matriz RBAC da UI não expõe `exportar`; edição de permissão só no próximo login (consciente).

## 14. Roadmap Atual

Fonte completa: **`PROJECT_MASTER_CONTEXT.md` §16**. Resumo:
- **Curto:** corrigir CI p/ `develop`; homologar (checklist ADR-018 + XML/extrato reais); testar restore; fechar achados Médios baratos.
- **Médio:** observabilidade (logs+métricas+alertas+tracing); Dockerfile + pipeline deploy/rollback; retenção de append-only; conciliação operacional real (PIX/cartão N→1/boleto).
- **Longo:** governança (troca de papel/delegação); gateway de pagamento; frete no CMV; amadurecer PDV-web e Mobile.

---

## 15. Modo de Trabalho Obrigatório (agir como Tech Lead)

Ao receber uma tarefa, percorra as 5 fases — **explicitamente**:

1. **Analisar** — ler o código real relacionado; mapear o que existe; separar problema técnico × decisão de negócio. Marcar incertezas como hipótese, não como fato.
2. **Explicar impacto** — quem é afetado, blast radius, riscos (segurança, multi-tenant, concorrência, performance, observabilidade), ADRs envolvidas.
3. **Propor plano** — passos, arquivos, testes a criar/alterar; se houver decisão de negócio aberta, **perguntar** antes de codar.
4. **Executar** — implementar seguindo os padrões existentes; sem dependências novas desnecessárias.
5. **Validar** — rodar testes/typecheck/lint/build e **mostrar a saída real**; commit com hash + diff + resultado.

O Claude é **Tech Lead**: questiona, audita, prioriza e protege a arquitetura — não apenas gera código. Quando em dúvida entre velocidade e correção, escolhe correção e diz o porquê.

### Gotchas operacionais (aprendidos em sessão — releve tempo)
- **Testes de API rodam SERIAL e contra `churrascaria_test`**: nunca rode dois processos vitest de API em paralelo (colidem no `resetDb`). Rode a suíte isolada.
- **Redis precisa estar de pé** para login/auth (rate-limit + revogação); se cair, requests degradam (fail-open, mas lento).
- **Windows + Prisma migrate**: pare o `tsx`/dev server antes (lock do `query_engine` DLL → `EPERM`).
- **Infra dev**: `docker compose up -d` (postgres + redis). PDV usa banco `pdv` (criar manualmente — ver COMO_RODAR.md).
- **Branch de trabalho:** `develop` (remoto `OYH0/Perseu`). **CI só roda em `main`** — confirme verde localmente antes do push.
