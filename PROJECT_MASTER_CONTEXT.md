# PROJECT_MASTER_CONTEXT

> Documento mestre de contextualização técnica. Objetivo: permitir que qualquer dev/IA
> continue o desenvolvimento sem redescobrir a arquitetura.
>
> **Régua de evidência** (auditoria cética): cada afirmação é classificada.
> `[V]` = verificado por leitura do código real · `[I]` = inferência a partir do código ·
> `[H]` = hipótese a validar · `[NV]` = não verificado nesta auditoria.
>
> Auditoria gerada por leitura direta do repositório `OYH0/Perseu` (branch `develop`).
> Última atualização: 2026-06-28. **Nenhuma alteração de código foi feita — só documentação.**

---

## 1. Visão Geral do Projeto

- **Nome:** `churrascaria-system` (package raiz) `[V]`. Produto comercial referido como **"Perseu"** (ERP+CRM white-label, multi-tenant) `[I — nome de produto não aparece no código; vem do contexto do projeto]`.
- **Objetivo principal:** plataforma SaaS de gestão (ERP + CRM) **white-label e multiempresa**, vendida a grupos (tenants), com um **PDV offline-first** acoplado por eventos. `[V — schema Grupo/Empresa/Plano/Assinatura, ADRs]`
- **Problema que resolve:** centralizar estoque, financeiro, compras, CRM, RH e vendas de redes de food-service (e, por ser white-label, outros segmentos), eliminando redigitação — ver ADR-016 (Compras como motor). `[V]`
- **Público-alvo:** redes/grupos com múltiplas empresas e lojas (seed cita "Cia. do Churrasco", "Camerino", "Johnny Rockets"). `[V — README]`
- **Status atual:** em desenvolvimento ativo; vários módulos em estado "pronto para homologação". `[V — ADRs + commits]`

### Principais módulos (verificados em `apps/api/src/modules`) `[V]`
`admin, alertas, audit, auth, compras, crm, dashboard, empresas, estoque, export, financeiro, notify, pedidos, plataforma, public, relatorios, rh, settings, usuarios`.

### Funcionalidades concluídas `[V — código + testes lidos nesta sessão]`
- **Compras-motor / NF-e:** parser XML determinístico, preview, bloqueio de duplicata (P0), desconto no custo médio (P1), unidade incompatível (P2), reconciliação Σ duplicatas × vNF, cascata transacional (estoque + custo médio + conta a pagar + pedido) com E2E e idempotência.
- **Conciliação bancária:** import OFX/CSV idempotente, dedupe, motor de sugestão, e **auto-conciliação** (preview/execução, gate de ambiguidade) com UI.
- **RBAC / ciclo de usuário:** convite → aceite (tela pública) → matriz de permissões → off-boarding (remoção de vínculo + revogação imediata por empresa) → cancelamento de convite; tudo com testes.
- **Financeiro:** despesas/receitas com pagamentos/recebimentos parciais (ledger), centro de custo hierárquico (rollup), DRE/fluxo por período unificado (ADR-017).

### Funcionalidades em andamento / parciais `[V/H]`
- **PDV** (`apps/pdv-api`, `apps/pdv-web`): existe, integrado por eventos (BullMQ); `pdv-web` tem deps mínimas (só react/react-dom) → **estágio inicial** `[I]`.
- **Mobile** (`apps/mobile`, Expo): existe; profundidade de telas **`[NV]`**.
- **Faturamento/cobrança:** modelos `Plano`/`Assinatura` prontos; gateway (Asaas/Mercado Pago) é seam não implementado `[V — schema + ADR-014]`.

### Funcionalidades planejadas (deliberadamente fora) `[V — ADR-018 + conversas]`
- Troca de papel (staff⇄admin⇄master) e governança avançada — dependem de regras de negócio.
- Frete/outras despesas rateadas no CMV — decisão contábil aberta (ADR-016 backlog).
- NF-e parcelada real (homologação aguardando insumo).
- Observabilidade do fail-open de revogação (ADR-018 gap rastreado).

---

## 2. Arquitetura Geral

**Monorepo Turborepo** com 6 apps + 4 packages. Comunicação CRM↔PDV **exclusivamente por eventos versionados** (ADR-002) via **BullMQ/Redis**. `[V]`

```mermaid
flowchart TB
    subgraph Clientes
      WEB["apps/web — CRM/ERP (React 18 + Vite)"]
      MOB["apps/mobile — Expo / React Native"]
      PDVW["apps/pdv-web — PDV (React 18, offline-first)"]
      LAND["apps/landing — landing comercial"]
    end
    subgraph Backends
      API["apps/api — Fastify 4 + Prisma 6 (CRM)"]
      PDVA["apps/pdv-api — Fastify 4 + Prisma (PDV)"]
    end
    subgraph Infra
      PG[("PostgreSQL 16")]
      RDS[("Redis 7")]
      Q{{"BullMQ — filas CRM↔PDV + DLQ"}}
      UP["/uploads (static, @fastify/static)/"]
    end
    subgraph Externos
      RESEND["Resend (e-mail) — opcional"]
      EXPO["Expo Push — notificações mobile"]
    end

    WEB -->|REST + JWT| API
    MOB -->|REST + JWT| API
    PDVW -->|REST| PDVA
    LAND -->|/public| API
    API <--> PG
    API <--> RDS
    API --> Q
    PDVA <--> Q
    PDVA <--> PG
    API -.->|no-op sem credencial| RESEND
    API -.-> EXPO
    Q -. eventos versionados .-> PDVA
```

- **Frontend Web:** `apps/web` (React 18 + Vite 6 + TanStack Query + react-router). `[V]`
- **Mobile:** `apps/mobile` (Expo ~56, React Native 0.85, expo-router). `[V]`
- **Backend(s):** `apps/api` (CRM/ERP) e `apps/pdv-api` (PDV) — ambos Fastify 4 + Prisma 6. `[V]`
- **Banco:** PostgreSQL 16 (compartilhado; `pdv-api` usa `@churrascaria/contracts` e Prisma). `[V — docker-compose, package.json]`
- **Cache/Filas:** Redis 7 (rate-limit, revogação de acesso, BullMQ). `[V]`
- **Storage:** filesystem local via `@fastify/static` (`/uploads`). `[V — dep + ADR]` Sem S3/cloud storage `[NV]`.
- **Serviços externos:** Resend (e-mail, opcional/no-op sem `RESEND_API_KEY`), Expo Push (mobile). `[V — .env.example, código notify]`
- **Autenticação:** JWT (@fastify/jwt) + refresh em tabela `Sessao`; 2FA TOTP (otplib). `[V]`

---

## 3. Stack Tecnológica `[V — package.json de cada app]`

### Frontend Web (`apps/web`)
- Framework/linguagem: **React 18.3 + TypeScript 5.7**, build **Vite 6**.
- Estado/dados: **TanStack Query v5** (sem Redux/Zustand). HTTP: **axios**.
- Roteamento: **react-router-dom v6**.
- UI: **componentes próprios** (`apps/web/src/ui` + `packages/ui`); **sem** lib de UI externa (MUI/Chakra). `[I]`
- Validação: **zod** (via `@churrascaria/shared`). Gráficos: **não há lib** dedicada → SVG/markup próprios `[I]`.
- QR: **html5-qrcode**. E2E: **Playwright**.

### Mobile (`apps/mobile`)
- Framework: **Expo ~56 / React Native 0.85.3 / React 19.2.3** (TS ~6.0.3). `[V]`
- Navegação: **expo-router**. Estado: **TanStack Query**. HTTP: axios.
- Plugins: expo-secure-store (token), expo-notifications (push), expo-linear-gradient, react-native-reanimated, react-native-svg, lucide-react-native.
- ⚠️ Versões muito recentes (RN 0.85, React 19.2, Expo 56, TS 6) — reportadas como lidas; compatibilidade real `[NV]`.

### Backend (`apps/api`)
- Framework/linguagem: **Fastify 4.29 + TypeScript 5.7** (ESM, executado com **tsx**).
- ORM: **Prisma 6.1** (`@prisma/client`).
- Auth/segurança: **@fastify/jwt**, **bcryptjs**, **otplib** (TOTP 2FA), **qrcode**, **@fastify/helmet** (CSP), **@fastify/cors**, **@fastify/rate-limit**, **@fastify/cookie**.
- Middlewares/recursos: **@fastify/multipart** (upload), **@fastify/static** (/uploads), **@fastify/swagger(-ui)** (só dev), **bullmq** + **ioredis** (filas/cache), **pdfkit** (export PDF), **zod** (validação).
- Testes: **vitest**.

### PDV (`apps/pdv-api` / `apps/pdv-web`)
- pdv-api: Fastify 4 + Prisma 6 + bullmq + ioredis + @fastify/jwt + zod; consome `@churrascaria/contracts`. `[V]`
- pdv-web: React 18 + Vite 6, **deps mínimas** (react/react-dom apenas) → muito inicial. `[V]`

### Banco de Dados
- **PostgreSQL 16** (alpine). ORM **Prisma** (migrations versionadas). 45 modelos. `[V]`

### DevOps
- **Docker:** `docker-compose.yml` sobe **apenas infra** (postgres + redis). **Não há Dockerfile dos apps** → sem imagem de produção dos serviços. `[V]`
- **CI/CD:** GitHub Actions `.github/workflows/ci.yml` — 4 jobs (shared, api, web, **e2e Playwright**), services postgres+redis. **Dispara em `push`/`PR` para `main`** — **NÃO** em `develop` (branch de trabalho atual). `[V — ⚠️ achado]`
- **Cloud/hospedagem:** **`[NV]`** — nenhum IaC, manifesto k8s, ou config de deploy encontrado. `start-dev.ps1`/`stop-dev.ps1` são scripts locais de dev. `[V]`

---

## 4. Estrutura de Diretórios `[V]`

```
churrascaria-system/
├─ apps/
│  ├─ api/         # Backend CRM/ERP (Fastify+Prisma). src/modules/* + prisma/ + tests/
│  ├─ web/         # Frontend CRM/ERP (React/Vite). src/{screens,ui,auth,layout,lib,periodo,grupo}
│  ├─ mobile/      # App Expo/React Native (expo-router)
│  ├─ pdv-api/     # Backend PDV (Fastify), consome contracts
│  ├─ pdv-web/     # Frontend PDV (React, offline-first, inicial)
│  └─ landing/     # Landing page comercial
├─ packages/
│  ├─ shared/      # Lógica de negócio PURA + validators zod (17 módulos, c/ testes)
│  ├─ contracts/   # Contratos de eventos versionados (zod) CRM↔PDV (BullMQ)
│  ├─ ui/          # Componentes/primitivos de UI compartilhados
│  └─ config/      # tsconfig/eslint compartilhados
├─ scripts/        # backup.ps1, restore.ps1, registrar-backup-diario.ps1 (PowerShell)
├─ design/         # Assets de design
├─ backups/        # Saída de backups gerados (conteúdo runtime)
├─ .github/workflows/ci.yml
├─ docker-compose.yml  (postgres + redis)
├─ turbo.json · package.json (workspaces) · package-lock.json
├─ ARCHITECTURE_DECISIONS.md  (ADR-001..018)
├─ COMO_RODAR.md · README.md
└─ start-dev.ps1 · stop-dev.ps1 · .prettierrc · .gitignore
```

### Pontos de atenção estrutural
- **`spec-driven-system.md`**: README e testes referenciam (`§4.1`, etc.), mas **o arquivo NÃO está na raiz** (não apareceu no `ls`). Pode estar gitignored/removido → **referência órfã**. `[V — achado]`
- **`backups/`** versionado na raiz: pode conter dumps runtime; confirmar se está no `.gitignore`. `[H]`
- **`.turbo/`**: cache do Turborepo (deve ser ignorado). `[I]`
- **Código morto / duplicado / temporário:** **`[NV]`** — não rodei análise de dead-code. Indício pontual: `ehConciliacaoAutomatica` era código morto até RBAC/Conciliação ligar (corrigido nesta sessão). Para varredura: `ts-prune` / `knip`.

---

## 5. Banco de Dados `[V — schema.prisma, 45 modelos]`

### Tabelas (45) por domínio
- **Plataforma/SaaS:** `Grupo`, `Plano`, `Assinatura`, `LeadPlataforma`.
- **Tenancy/usuários:** `Empresa`, `EmpresaConfig`, `Unidade`, `Usuario`, `UsuarioEmpresa`, `ConviteUsuario`, `Sessao`, `Impersonacao`, `UserPreference`.
- **Catálogo white-label:** `TipoEstoque`, `Categoria`.
- **Financeiro:** `Despesa`, `PagamentoDespesa`, `Receita`, `RecebimentoReceita`, `CentroCusto`, `RecorrenciaFinanceira`.
- **Conciliação:** `ContaBancaria`, `ExtratoBancario`, `TransacaoBancaria`.
- **Estoque:** `ItemEstoque`, `MovimentacaoEstoque`, `Transferencia`, `Descongelamento`.
- **Pedidos:** `Pedido`, `PedidoHistorico`, `ItemPedido`.
- **Compras-motor:** `DocumentoCompra`, `ItemDocumentoCompra`, `VinculoProdutoFornecedor`.
- **CRM:** `Cliente`, `Fornecedor`, `Lead`, `Oportunidade`, `LeadHistorico`.
- **Operação/PDV:** `OperadorCaixa`, `EventoProcessado`, `Alerta`.
- **RH:** `Funcionario`. **Auditoria:** `AuditLog`. **Backup:** `Backup`.

### DER (núcleo — relacionamentos principais) `[V]`
```mermaid
erDiagram
    Grupo ||--o{ Empresa : tem
    Grupo ||--|| Assinatura : possui
    Plano ||--o{ Assinatura : referencia
    Empresa ||--o{ UsuarioEmpresa : vincula
    Usuario ||--o{ UsuarioEmpresa : pertence
    Usuario ||--o{ Sessao : refresh
    Empresa ||--o{ ConviteUsuario : convida
    Empresa ||--o{ Unidade : lojas
    Empresa ||--o{ Despesa : tem
    Empresa ||--o{ Receita : tem
    Despesa ||--o{ PagamentoDespesa : ledger
    Receita ||--o{ RecebimentoReceita : ledger
    CentroCusto ||--o{ Despesa : aloca
    CentroCusto ||--o{ Receita : aloca
    CentroCusto ||--o{ CentroCusto : hierarquia
    Empresa ||--o{ ContaBancaria : possui
    ContaBancaria ||--o{ ExtratoBancario : importa
    ExtratoBancario ||--o{ TransacaoBancaria : contem
    Empresa ||--o{ ItemEstoque : catalogo
    ItemEstoque ||--o{ MovimentacaoEstoque : ledger
    Pedido ||--o{ ItemPedido : linhas
    Pedido ||--o{ MovimentacaoEstoque : baixa
    Empresa ||--o{ DocumentoCompra : recebe
    DocumentoCompra ||--o{ ItemDocumentoCompra : extrai
    DocumentoCompra ||--|| Pedido : gera
    DocumentoCompra ||--o{ Despesa : "conta a pagar"
    ItemDocumentoCompra }o--|| ItemEstoque : matching
    Fornecedor ||--o{ DocumentoCompra : emite
    Empresa ||--o{ Cliente : tem
    Cliente ||--o{ Lead : converte
    Lead ||--o{ Oportunidade : gera
    Empresa ||--o{ Funcionario : emprega
```

### Índices, FKs, constraints `[V]`
- **Índices:** extensivos via `@@index` (ex.: `Despesa[empresaId,status]`, `ItemEstoque[empresaId,gtin]`, `AuditLog[empresaId,createdAt]`). `[V]`
- **Uniques de negócio:** `Empresa.cnpj`, `Usuario.email`, `Sessao.token`, `Pedido.numero`, `ItemEstoque.codigoQr`, `ExtratoBancario(contaBancariaId,hashArquivo)`, `TransacaoBancaria(contaBancariaId,dedupeKey)`, `Alerta.chaveUnica`, `VinculoProdutoFornecedor(empresaId,descricaoNorm)`, `DocumentoCompra.pedidoId`, `UsuarioEmpresa(usuarioId,empresaId)`. `[V]`
- **onDelete:** `Cascade` em ledgers/filhos (PagamentoDespesa, RecebimentoReceita, ItemPedido, Extrato/Transacao, ItemDocumentoCompra…); `Assinatura`→`Grupo` Cascade. `[V]`
- **Triggers/Views:** **nenhuma** — Prisma não define triggers; lógica fica na aplicação. `[V]`
- **Decimais:** dinheiro em `Decimal(12,2)`/`(14,2)`; quantidades `Decimal(10,3)`; valorUnitário compras `Decimal(12,4)`. `[V]`
- **Soft-delete:** `deletedAt` em Despesa/Receita/ItemEstoque/Pedido/Cliente/Fornecedor/Funcionario/Lead/Oportunidade (filtrar `deletedAt:null`). `[V]`
- **Migrations:** 37 versionadas (`prisma/migrations/*`), de `20260525_init` a `20260624_item_doc_desconto_liquido`. `[V]`

---

## 6. APIs `[V parcial]`

Prefixos e guarda de módulo verificados em `apps/api/src/server.ts:153-179`:

| Prefixo | Módulo RBAC (`comModulo`) | Auth |
|---|---|---|
| `/auth` | — (público/login) | parcial |
| `/dashboard`,`/despesas`,`/receitas`,`/recorrencias`,`/financeiro`,`/financeiro/conciliacao`,`/financeiro/centros-custo`,`/relatorios` | `financeiro` | JWT |
| `/estoque`,`/compras` | `estoque` | JWT |
| `/pedidos` | `pedidos` | JWT |
| `/alertas` | `alertas` | JWT |
| `/clientes`,`/fornecedores`,`/leads`,`/oportunidades` | `crm` | JWT |
| `/rh` | `rh` | JWT |
| `/backups`,`/convites`,`/export`,`/settings`,`/admin`,`/empresas`,`/public` | **sem `comModulo`** (guarda interna) | varia |

**Endpoints lidos integralmente nesta auditoria `[V]`:**
- **Compras:** `POST /compras/documentos/xml-preview` (dry-run), `POST /compras/documentos/xml` (grava), `POST /compras/documentos/manual`, `POST /compras/documentos/upload` (501), `GET /compras/documentos[/:id][/rastreabilidade]`, `PATCH /compras/itens/:id`, `POST /compras/itens/:id/criar-produto`, `POST /compras/documentos/:id/aprovar`, `DELETE /compras/documentos/:id`, `GET /compras/fornecedores/:id/historico`.
- **Conciliação:** `GET/POST /financeiro/conciliacao/contas`, `POST /financeiro/conciliacao/importar`, `GET /financeiro/conciliacao/transacoes`, `POST /transacoes/:id/{conciliar,ignorar,desfazer}`, `POST /financeiro/conciliacao/auto/preview`, `POST /financeiro/conciliacao/auto`.
- **Centro de Custo:** `GET/POST/PUT/DELETE /financeiro/centros-custo[...]`, `GET /financeiro/centros-custo/rollup`.
- **Convites:** `POST /convites`, `GET /convites`, `GET /convites/info/:token`, `POST /convites/aceitar`, `DELETE /convites/:id`.
- **Admin/RBAC:** `GET /admin/usuarios`, `PUT /admin/usuarios/:id/permissoes`, `DELETE /admin/usuarios/:id/empresas/:empresaId`, `GET /admin/estrutura`, `GET /admin/plataforma/*` (DEV).
- **Backups:** `POST/GET /backups`, `GET /backups/:id/download`, `POST /backups/importar`, `DELETE /backups/:id`.
- **Export:** `GET /export/{despesas,receitas,pedidos,relatorios}.pdf`.

**Demais módulos (dashboard, despesas, receitas, estoque, pedidos, crm, rh, alertas, settings, empresas, public, plataforma):** endpoints **não lidos exaustivamente** → **`[NV]`**. Request/response detalhados por endpoint: derivar dos arquivos `*.routes.ts` + Swagger em `/docs` (dev).

---

## 7. Sistema de Autenticação `[V — auth.service.ts, jwt.ts, auth.routes.ts, middleware/auth.ts]`

- **JWT stateless**, `expiresIn` = `JWT_EXPIRES_IN` (default **8h**; CI usa **15m**). Assinado com `JWT_SECRET` (fail-fast no boot em produção se ausente/fraco, `jwt.ts:14-16`).
- **Refresh token** (30d) persistido em `Sessao` (`@unique token`, `jti` para unicidade). `POST /auth/refresh` **reconstrói o payload do banco** (`auth.routes.ts:153`) → permissões/empresas sempre frescas.
- **2FA TOTP** (otplib) + **backup codes** (sha256). Gate de plataforma exige 2FA (`requirePlataforma`).
- **Hardening:** rate-limit de login via Redis (5 tentativas/15min), `forcarTrocaSenha` no 1º acesso, senha forte (`validarSenhaForte`: 8+ / maiúscula / número / especial).
- **Revogação imediata por empresa (RBAC-02 / ADR-018):** marca Redis `auth:revogado:{user}:{empresa}`; `authenticate` faz `mget` e **live-filtra** empresas revogadas de `request.user.empresaIds`/`permissoes`. **Fail-open** (Redis fora → não filtra). TTL acoplado a `JWT_EXPIRES_IN`. Hash-tag p/ Redis Cluster.
- **Multiempresa:** master vê todo o grupo; admin/staff só empresas atribuídas; isolamento por `escopoEmpresa`/`authorizeEmpresa`.

---

## 8. Sistema de Permissões `[V — middleware/auth.ts]`

- **Papéis de tenant** (`UsuarioEmpresa.papel`): `master` > `admin` > `staff` (ORDEM_PAPEL).
- **Papel de plataforma** (`Usuario.papelSistema`): `dev` (poderes), `suporte`/`auditoria` (reservados). DEV é superusuário.
- **RBAC granular por módulo:** `UsuarioEmpresa.permissoes` = `[{modulo, acoes[]}]`; ações `visualizar|criar|editar|excluir|exportar` (`'*'` = tudo). Aplicado por **prefixo de módulo** via `comModulo`→`requireModulo` (server.ts:42-46). **DEV e master bypassam** `requireModulo` (auth.ts:111).
- **PDV** tem RBAC próprio (`OperadorCaixa.papel`: operador|supervisor|gerente|administrador|master). `[V — schema]`
- Hierarquia/escopo (regra do projeto): master = grupo; DEV = global.

---

## 9. Módulos de Negócio

### CRM `[V — schema + módulos crm]`
- Entidades: `Cliente` (PF/PJ, fidelidade/pontos/cashback/saldoCredito, métricas pré-calc.), `Fornecedor`, `Lead`, `Oportunidade` (funil: novo→contato→proposta→negociação→fechado), `LeadHistorico`.
- Fluxo: Lead → conversão em Cliente (`Lead.clienteId`) → Oportunidades no pipeline.

### Estoque `[V]`
- `ItemEstoque` universal (gtin/sku/unidadeMedida/ncm/marca, custo médio, precoVenda p/ PDV).
- **Ledger imutável** `MovimentacaoEstoque` (event sourcing; saldo = soma das aprovadas; motivos: perda/quebra/ajuste/entrada_nf…; fluxo de aprovação p/ baixas manuais).
- `Transferencia` entre unidades; `Descongelamento` (específico food-service).

### Financeiro `[V]`
- `Despesa`/`Receita` com **ledger de pagamentos/recebimentos parciais**; parcelamento (`grupoParcelamento`); juros/multa/desconto; previsão vs realizado (fluxo de caixa).
- `CentroCusto` **hierárquico** (rollup nos pais); DRE/fluxo por período unificado (ADR-017).
- `RecorrenciaFinanceira` (worker gera lançamentos fixos mensais).
- **Conciliação bancária** (ver §1) e **Compras-motor** (cascata → conta a pagar).

### PDV `[I/NV]`
- `apps/pdv-api` + `apps/pdv-web` + `OperadorCaixa` + `EventoProcessado` (idempotência de `venda.realizada`). Vendas/pagamentos/fechamento de caixa: **arquitetura por eventos confirmada**, detalhe de implementação **`[NV]`**.

### Mobile `[NV]`
- Expo/expo-router presente; funcionalidades existentes/faltantes **não auditadas**.

---

## 10. Dependências `[V — package.json; análise de risco parcial]`

- **Críticas:** fastify, @prisma/client/prisma, @fastify/jwt, ioredis, bullmq, bcryptjs, otplib, zod, react, vite, @tanstack/react-query, expo/react-native.
- **Obsoletas/desatualizadas:** **`[NV]`** — não rodei `npm outdated`. Nota: `bcryptjs` (puro JS, mais lento que `bcrypt` nativo) é escolha conhecida, não erro.
- **Sem uso (dead deps):** **`[NV]`** — rodar `depcheck`/`knip`.
- **Vulnerabilidades:** **`[NV]`** — rodar `npm audit`. Não há lockfile de auditoria de segurança no repo.

---

## 11. Qualidade de Código `[I/parcial]`

- **Coesão alta** em `packages/shared/business` (17 módulos puros, 1 responsabilidade cada, todos com `.test.ts`). `[V]`
- **Separação de camadas:** lógica pura (shared) ↔ I/O (api modules) ↔ UI (web). Compras isola "extrair → criar (sem efeito) → aprovar (cascata)". `[V — ADR-016]`
- **Acoplamento global introduzido:** `authenticate` agora depende de Redis (`mget`/request). Documentado (ADR-018), blast radius alto. `[V]`
- **SOLID/Clean Arch formal:** não é arquitetura hexagonal explícita; é modular por feature. Avaliação completa de complexidade/duplicação **`[NV]`** (rodar `eslint`/`ts-prune`/SonarQube).

---

## 12. Segurança `[V parcial — achados desta sessão]`

- **Segredos:** `.env.example` só com placeholders; `.env` real **não versionado** (`[I — não está no git ls]`). JWT_SECRET com fail-fast em prod. ✅
- **SQL Injection:** mitigado por Prisma (queries parametrizadas); sem SQL cru exceto `SELECT 1` health. `[V]`
- **CSP/Headers:** `@fastify/helmet` com CSP endurecida (server.ts:61-80). ✅
- **CORS:** restrito a `FRONTEND_URL`/`LANDING_URL` em produção. ✅
- **Rate limit:** global 100/min + login 5/15min. ✅
- **XSS/CSRF/SSRF:** **`[NV]`** — XSS depende do front (React escapa por padrão; checar `dangerouslySetInnerHTML`); CSRF (API é Bearer-token, não cookie de sessão → baixo risco); SSRF (checar fetch externos: health do PDV, Resend).
- **ACHADO (Médio) — `/export` sem RBAC de módulo:** `GET /export/*.pdf` não passa por `requireModulo('financeiro')`; um usuário da empresa **sem** permissão financeiro pode exportar despesas/receitas em PDF (intra-tenant; isolamento de empresa preservado). Evidência: `server.ts:172`, `export.routes.ts:11-12`. `[V]`
- **ACHADO (Médio) — fail-open silencioso da revogação:** sem log/métrica (ADR-018 gap). `[V]`
- **HIPÓTESE — master desvinculado em rota só-`requireModulo` sem escopo de empresa:** refutada p/ listagens (escopoEmpresa); não verificada p/ mutações por id. Validar varrendo POST/PUT/DELETE dos módulos `comModulo`. `[H]`

---

## 13. Performance `[I/parcial]`

- **`authenticate` + 1 `mget` Redis por request autenticado** (blast radius global; master tem `empresaIds` = grupo inteiro → mget maior). `[V]`
- **Conciliação — candidatos sem filtro de data:** `montarCandidatos` carrega TODAS as despesas `Pago`/receitas `Recebida` do histórico e filtra em JS (`conciliacao.routes.ts:45-52`) → cresce com o histórico. `[V — achado]`
- **Tabelas append-only sem retenção:** `AuditLog`, `MovimentacaoEstoque`, `TransacaoBancaria`, `PedidoHistorico` crescem sem pruning. `[V]`
- **Re-renderizações/memória/CPU front:** **`[NV]`** (sem profiling).
- Índices DB parecem adequados ao acesso multi-tenant `[I]`.

---

## 14. Estado Atual do Projeto

- **Funcionando (verificado por testes nesta sessão):** Compras-motor, Conciliação (+auto), RBAC completo, Financeiro/Centro de Custo. shared **209** testes / API **242** testes observados verdes nesta sessão (CI é o gate autoritativo). `[V — execuções desta sessão]`
- **Parcial:** PDV (eventos ok, web inicial), Mobile (existe, profundidade `[NV]`), Faturamento (modelos sim, gateway não), Observabilidade (logs pino + health; sem métricas/alertas/tracing).
- **Quebrado:** **nenhum confirmado** nesta auditoria `[NV — não rodei a suíte completa neste turno de auditoria; última execução verde foi em turno anterior]`.
- **Pendente:** troca de papel, frete no CMV, NF-e parcelada real, observabilidade do fail-open, deploy/CI em `develop`.

---

## 15. Débito Técnico (priorizado)

**Alta**
- CI dispara só em `main`; trabalho ocorre em `develop` → PRs/pushes em develop **não rodam CI**. `[V]`
- Ausência de pipeline de deploy/rollback e de Dockerfile dos apps (sem imagem de produção). `[V]`
- Restore de backup **não comprovadamente testado** + `backups/` possivelmente versionado. `[H/V]`

**Média**
- `/export` sem RBAC de módulo (§12). `[V]`
- Observabilidade do fail-open de revogação inexistente (ADR-018). `[V]`
- Retenção/pruning de tabelas append-only (AuditLog etc.). `[V]`
- `montarCandidatos` (conciliação) sem filtro de data → escala ruim. `[V]`
- Acoplamento de Redis no caminho autenticado (latência global). `[V]`
- README com contagens de teste desatualizadas + referência órfã a `spec-driven-system.md`. `[V]`

**Baixa**
- Matriz RBAC da UI não expõe ação `exportar` (backend aceita). `[V — turno anterior]`
- Edição de permissão só vale no próximo login (decisão consciente). `[V]`

---

## 16. Roadmap Técnico

**Curto prazo (homologação, sem features novas)**
1. Corrigir trigger do CI para `develop` (ou política de PR). `[recomendação]`
2. Homologar ciclos (checklist ADR-018 + XML real + extrato real).
3. Testar **restore** de backup ponta a ponta; confirmar `.gitignore` de `backups/`.
4. Fechar achados Médios baratos: `/export` sob `comModulo`; atualizar README.

**Médio prazo (prontidão de produção)**
5. Observabilidade: logs estruturados + métricas (incl. fail-open) + alertas + tracing.
6. Dockerfile dos apps + pipeline deploy/rollback + estratégia de migração em prod.
7. Retenção/particionamento de tabelas append-only.
8. Conciliação operacional real (PIX com tarifa, cartão N→1, boleto) — orientado por métricas de uso.

**Longo prazo**
9. Governança: troca de papel/delegação/aprovações; gateway de pagamento (Asaas/MP).
10. Política contábil de frete no CMV; amadurecer PDV-web e Mobile.

---

## 17. Notas de manutenção deste documento

- Este arquivo é **memória permanente**: ao concluir uma frente, atualize §14/§15 e os ADRs (`ARCHITECTURE_DECISIONS.md`, fonte primária das decisões 001-018).
- **O que NÃO foi verificado nesta auditoria** (para um próximo passe): endpoints completos por módulo; telas do Mobile e do PDV-web; `npm audit`/`outdated`/dead-code; profiling de performance; conteúdo de `apps/landing`, `packages/ui`, `packages/contracts` (apenas propósito inferido); o arquivo `spec-driven-system.md` (referenciado, não localizado).
- Para verificação independente: `git log --oneline origin/develop`, `git show <hash>`, `npm run -w @churrascaria/api test`, Swagger em `/docs` (dev).
