# PROJECT_MASTER_CONTEXT

> Documento mestre de contextualização técnica. Objetivo: permitir que qualquer dev/IA
> continue o desenvolvimento sem redescobrir a arquitetura.
>
> **Régua de evidência** (auditoria cética): cada afirmação é classificada.
> `[V]` = verificado por leitura do código real · `[I]` = inferência a partir do código ·
> `[H]` = hipótese a validar · `[NV]` = não verificado nesta auditoria.
>
> Auditoria gerada por leitura direta do repositório `OYH0/Perseu` (branch `develop`).
> Última atualização: **2026-08-29** — passada de white-label (§9.6): o produto ainda
> falava como a churrascaria de origem, e em três pontos isso não era vocabulário, era
> bug. Também fechou o achado `/export` (§12) e auditou o Mobile, que estava `[NV]`. A auditoria original (2026-06-28) não alterou código;
> a revisão de 2026-08-27 sim — fechou o vazamento multi-tenant do **ADR-019**, destravou o
> E2E e incorporou os commits de deploy/CI/desktop de ago/2026. As seções §12, §14, §15 e §16
> foram reescritas com o resultado; o restante segue da auditoria original.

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
- **Compras — as 4 entradas do documento** (ADR-016 adendo, ago/2026). Ordem do mais confiável para o menos, e a ordem É o desenho: quando um caminho resolve, o seguinte nem é alcançado — o que também controla custo, já que só o último gasta por uso. `[V]`
  1. **XML da NF-e** — determinístico, sem custo, com validade jurídica.
  2. **Chave de acesso** (digitada, colada ou lida do QR) — `POST /compras/documentos/chave-preview`. Identifica emitente/UF/modelo/série/número e **avisa duplicata antes de qualquer conferência**.
  3. **PDF pela camada de texto** — `POST /compras/documentos/upload`, sem OCR e **sem dependência nova**: o texto do PDF vive em streams Flate e `node:zlib` descomprime de fábrica (`compras/pdf-chave.ts`).
  4. **Leitura por IA** — `POST /compras/documentos/foto` (`compras/ia-extrator.ts`), Claude `claude-opus-5` com structured outputs, confiança por campo e conferência obrigatória. Só para NFS-e municipal e foto/scan.
- **Cadastro manual pré-preenchido pela chave:** a rota `/documentos/manual` existia desde o #68 sem nenhuma tela; ganhou UI e passou a gravar `chaveNfe`/`serie` — é o que faz a trava de duplicata valer também no lançamento manual. `[V]`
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
- **Busca do XML na SEFAZ por chave** — seam pronto e desligado (`compras/sefaz.service.ts`). Não depende de código: exige e-CNPJ **de cada empresa cliente** (o certificado é por CNPJ e quem recebe as notas é o tenant, não a plataforma), decisão sobre custódia dessa credencial de terceiro, e manifestação — sem ela a consulta por chave devolve só o resumo, sem itens.
  - **Sem certificado não há atalho** (investigado em 2026-08-28): a consulta pública por chave devolve só o resumo desde o Ajuste SINIEF 16/2018 — sem itens, que é justamente o que o motor precisa. Sites que "geram DANFE pela chave" desenham a partir desse resumo; os que entregam XML completo o fazem **com certificado**. Ver ADR-016, adendo "Descartado". `[V]`
  - **Backlog junto:** checar a SITUAÇÃO da nota (autorizada/cancelada/denegada) antes de importar — importar nota cancelada gera estoque e conta a pagar de algo que não existe. Entra com o caminho do certificado, porque a consulta pública tem captcha por design. `[V]`
- Observabilidade do fail-open de revogação (ADR-018 gap rastreado).

---

## 2. Arquitetura Geral

**Monorepo Turborepo** com 7 apps + 3 packages (`apps/desktop` entrou em ago/2026; `packages/ui` não existe mais). Comunicação CRM↔PDV **exclusivamente por eventos versionados** (ADR-002) via **BullMQ/Redis**. `[V]`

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
- **Docker (dev):** `docker-compose.yml` sobe **apenas infra** (postgres + redis); os bancos `pdv`/`*_test` continuam sendo criados à mão (o `scripts/postgres-init/` só roda no compose de produção). `[V]`
- **Docker (produção):** `Dockerfile` para api, pdv-api, web e pdv-web + `docker-compose.prod.yml` + `.env.producao.example`, com um serviço `api-migrate` que roda `prisma migrate deploy` e sai. As APIs **não** são publicadas no host — só o proxy `/api` de cada front. Runbook em `DEPLOY.md`, validado por execução em 2026-08-18. `[V]`
- **CI/CD:** GitHub Actions `.github/workflows/ci.yml` — 4 jobs (shared, api, web, **e2e Playwright**), services postgres+redis. Dispara em `push`/`PR` para **`main` e `develop`** (corrigido em ago/2026). `[V]`
- **Cloud/hospedagem:** **`[NV]`** — não há IaC nem manifesto k8s; o deploy é o runbook manual do `DEPLOY.md` (docker compose no host). `start-dev.ps1`/`start-tudo.ps1`/`stop-dev.ps1` são scripts locais de dev (PowerShell). `[V]`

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
│  ├─ landing/     # Landing page comercial
│  └─ desktop/     # Shell Electron sobre o CRM web (Windows .exe + Linux AppImage)
├─ packages/
│  ├─ shared/      # Lógica de negócio PURA + validators zod (17 módulos, c/ testes)
│  ├─ contracts/   # Contratos de eventos versionados (zod) CRM↔PDV (BullMQ)
│  └─ config/      # tsconfig/eslint compartilhados
├─ scripts/        # backup.ps1, restore.ps1, registrar-backup-diario.ps1 (PowerShell)
├─ design/         # Assets de design
├─ backups/        # Saída de backups gerados (conteúdo runtime)
├─ .github/workflows/ci.yml
├─ docker-compose.yml  (postgres + redis)
├─ turbo.json · package.json (workspaces) · package-lock.json
├─ ARCHITECTURE_DECISIONS.md  (ADR-001..019)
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
- **Compras:** `POST /compras/documentos/xml-preview` (dry-run), `POST /compras/documentos/xml` (grava), `POST /compras/documentos/chave-preview` (chave/QR), `POST /compras/documentos/upload` (PDF → chave, cai na IA se configurada), `POST /compras/documentos/foto` (imagem → IA), `POST /compras/documentos/manual` (aceita `chaveNfe`/`serie`), `GET /compras/capacidades` (o que está ligado nesta empresa: xml/chave/buscaSefaz/ocr), `GET /compras/documentos[/:id][/rastreabilidade]`, `PATCH /compras/itens/:id`, `POST /compras/itens/:id/criar-produto`, `POST /compras/documentos/:id/aprovar`, `DELETE /compras/documentos/:id`, `GET /compras/fornecedores/:id/historico`.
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
- `Transferencia` entre unidades. `Descongelamento` existe no schema e nas rotas mas **não tem UI em nenhum front** — resíduo food-service da origem; peso morto, não vazamento de vocabulário. `[V — 2026-08-29]`

### Financeiro `[V]`
- `Despesa`/`Receita` com **ledger de pagamentos/recebimentos parciais**; parcelamento (`grupoParcelamento`); juros/multa/desconto; previsão vs realizado (fluxo de caixa).
- `CentroCusto` **hierárquico** (rollup nos pais); DRE/fluxo por período unificado (ADR-017).
- `RecorrenciaFinanceira` (worker gera lançamentos fixos mensais).
- **Conciliação bancária** (ver §1) e **Compras-motor** (cascata → conta a pagar).

### PDV `[I/NV]`
- `apps/pdv-api` + `apps/pdv-web` + `OperadorCaixa` + `EventoProcessado` (idempotência de `venda.realizada`). Vendas/pagamentos/fechamento de caixa: **arquitetura por eventos confirmada**, detalhe de implementação **`[NV]`**.

### Mobile `[V — auditado em 2026-08-29]`
- Expo/expo-router. Escopo por ADR-012: operação vai para o PDV, gestão de leitura no Mobile.
- **Varredura de controles mortos:** 11 botões existiam com ícone e sem handler (7 no mobile, 4 na web) — ligados. Junto vieram 4 rotas de `/export` que faltavam e as telas **Configurações**, **Backups** e **Administração do Grupo**, que só existiam na web (ADR-012 emendado: trocar senha e encerrar sessão são ações de segurança urgentes; exigir um notebook para revogar um dispositivo é o oposto de seguro). `[V — 5a7aadc, c094cca]`
- **Risco estrutural conhecido:** as interfaces do mobile são escritas à mão e divergem silenciosamente da API — 5 bugs de contrato achados até agora (`DRE.rotulo` vs `label`, `ExecutivoResp` inteiro errado, `/oportunidades` array vs `.data.data`, `SessaoAtiva.criadaEm` vs `createdAt`, `BackupResumo.empresaNome`). O TypeScript não vê porque o tipo local é a única fonte. Candidato natural a `packages/contracts`. `[V]`

### White-label: de onde vem o vocabulário do cliente `[V — 2026-08-29]`

Regra que faltava estar escrita, e cuja ausência produziu bugs reais: **nenhuma tela,
tipo ou constante pode conhecer os nomes de categoria/tipo de estoque de um cliente.**
O ramo entra por dois lugares e só por eles:

1. `provisioning.service.ts::SETORES` — templates por setor (eletrônicos, roupas,
   mercado, genérico) que criam tipos de estoque e categorias no ato do provisionamento.
2. As categorias que o master cadastra depois (`useCategorias`, tabela por grupo).

O produto nasceu de uma churrascaria e a origem tinha vazado para fora desses dois
lugares. Três dos achados **não eram estética**:

- `GET /estoque/carnes-mais-usadas` filtrava `tipoEstoque: 'camara-fria'` dentro do
  código. O card aparecia em três telas (Dashboard web, Inventário web, Estoque mobile)
  e vinha **vazio para todo cliente que não fosse churrascaria** — medido: 0 itens num
  tenant de eletrônicos com movimentação existindo. Virou `/itens-mais-movimentados`,
  com `tipoEstoque` como filtro opcional; o mesmo tenant passou a devolver 4 fatias.
  Alias da rota antiga mantido: app instalado no celular ainda chama o caminho velho.
- **Cores de categoria eram mapas fixos** com as quatro categorias da churrascaria
  (`Fixas/Insumos/Variáveis/Retiradas`), enquanto o provisionador cria
  `Fixas/Fornecedores/Impostos/Folha/Marketing`. Em todo grupo novo as categorias reais
  caíam no mesmo fallback: donut de despesas com **2 cores para 4 fatias** (Mercado) e
  **2 para 5** (Roupas). Corrigido por `packages/shared/src/business/categoria-tom.ts`,
  que distribui os tons sobre o conjunto exibido sem conhecer nome nenhum → 4/4 e 5/5.
  Hash do nome foi tentado e **descartado**: com 6 tons e 5 categorias a colisão é a
  regra (um vocabulário de ótica caiu 4-em-1). O que precisa ser distinto são as
  categorias mostradas **juntas** — propriedade do conjunto, não do nome.
- No mobile o mesmo mapa era pior: `catTone` testava `'bov'`/`'frango'`/`'suín'` e
  pintava de cinza tudo que não fosse carne.

Também saíram: `TipoEstoque` como união fechada dos cinco tipos da origem (é tabela por
grupo — o tipo mentia), `CategoriaCarnes`/`CategoriaEstoqueSeco`/… (0 usos),
`SUBCATEGORIAS_PADRAO` (0 consumidores — subcategoria real vem do banco), cinco rotas
legadas nomeadas com os estoques daquele cliente, e placeholders que davam exemplo de
ramo em vez de dizer o que o campo quer.

**Decidido NÃO mexer, com motivo:** o escopo npm `@churrascaria/*` (interno, só dev vê;
renomear toca todos os imports do monorepo sem ganho para o usuário — vale como decisão
separada); `apps/api/src/db/seed.ts` (é a demo de um cliente fictício específico, e uma
demo precisa ser sobre *algo* — diferente de um padrão oferecido a todo tenant);
`Health.tsx` "bancos churrascaria + pdv" (é o nome real dos bancos, e a tela é DEV-only).

---

---

## 10. Dependências `[V — package.json; análise de risco parcial]`

- **Críticas:** fastify, @prisma/client/prisma, @fastify/jwt, ioredis, bullmq, bcryptjs, otplib, zod, react, vite, @tanstack/react-query, expo/react-native.
- **`@anthropic-ai/sdk`** (api, ago/2026) — única dependência do caminho de IA (`compras/ia-extrator.ts`). Justificativa: não há leitura de imagem sem chamar um modelo, e o SDK oficial traz tipos e erros tipados (rate limit e credencial viram mensagem própria). **A leitura de PDF NÃO usa dependência**: `node:zlib` descomprime os streams e a busca é por 44 dígitos, não renderização. `[V]`
- **Obsoletas/desatualizadas:** **`[NV]`** — não rodei `npm outdated`. Nota: `bcryptjs` (puro JS, mais lento que `bcrypt` nativo) é escolha conhecida, não erro.
- **Sem uso (dead deps):** **`[NV]`** — rodar `depcheck`/`knip`.
- **Vulnerabilidades:** **`[NV]`** — rodar `npm audit`. Não há lockfile de auditoria de segurança no repo.

---

## 11. Qualidade de Código `[I/parcial]`

- **Coesão alta** em `packages/shared/business` (17 módulos puros, 1 responsabilidade cada, todos com `.test.ts`). `[V]`
- **Separação de camadas:** lógica pura (shared) ↔ I/O (api modules) ↔ UI (web). Compras isola "extrair → criar (sem efeito) → aprovar (cascata)". `[V — ADR-016]`
- **O motor não conhece a origem do documento:** todo caminho de entrada produz a mesma `ExtracaoDocumento`, e `montarPreview(empresaId, ex)` monta a conferência a partir dela. É o que permite XML, chave, PDF e IA reusarem matching, avisos e aprovação **sem um segundo caminho de aprovação para manter**. `[V]`
- **Acoplamento global introduzido:** `authenticate` agora depende de Redis (`mget`/request). Documentado (ADR-018), blast radius alto. `[V]`
- **SOLID/Clean Arch formal:** não é arquitetura hexagonal explícita; é modular por feature. Avaliação completa de complexidade/duplicação **`[NV]`** (rodar `eslint`/`ts-prune`/SonarQube).

---

## 12. Segurança `[V parcial — achados desta sessão]`

- **Segredos:** `.env.example` só com placeholders; `.env` real **não versionado** (`[I — não está no git ls]`). JWT_SECRET com fail-fast em prod. ✅
- **SQL Injection:** mitigado por Prisma (queries parametrizadas); sem SQL cru exceto `SELECT 1` health. `[V]`
- **CSP/Headers:** `@fastify/helmet` com CSP endurecida (server.ts:61-80). ✅
- **CORS:** restrito a `FRONTEND_URL`/`LANDING_URL` em produção. ✅
- **Rate limit:** global 100/min + rotas de credencial 5/min por IP. `LOGIN_RATE_LIMIT_MAX` afrouxa o limite fora de produção (o E2E estourava os 5/min e derrubava testes sem relação com auth); em produção o override é ignorado. ✅ `[V]`
- **XSS/CSRF/SSRF:** **`[NV]`** — XSS depende do front (React escapa por padrão; checar `dangerouslySetInnerHTML`); CSRF (API é Bearer-token, não cookie de sessão → baixo risco); SSRF (checar fetch externos: health do PDV, Resend).
- **RESOLVIDO (era Médio) — `/export` sem RBAC de módulo.** As 8 rotas de `GET /export/*.pdf` agora declaram `preHandler: [requireModulo(...)]` individualmente — `financeiro` para despesas/receitas/relatórios, `pedidos`, `crm`, `rh` e `estoque` para as demais. Foi por rota e não por prefixo porque o mesmo arquivo serve módulos diferentes; `comModulo` no `server.ts` daria um módulo só para todos. `[V — export.routes.ts:23,79,132,188,253,286,320,359]`
- **RESOLVIDO (Médio) — credencial de cliente impressa na tela de login.** `Login.tsx` exibia `lucas@grupocamerino.com.br / Churrasco@2026` em texto puro, **em qualquer ambiente**, para qualquer visitante da página. Agora está atrás de `import.meta.env.DEV` e usa credencial de demonstração. Achado de carona na passada de white-label (§9.6). `[V — f7783b0]`
- **ACHADO (Médio) — fail-open silencioso da revogação:** sem log/métrica (ADR-018 gap). `[V]`
- **CONFIRMADO e CORRIGIDO (Crítico) — vazamento entre tenants (ADR-019).** A hipótese abaixo, deixada em aberto na auditoria de junho, se confirmou em 2026-08-27 — e era pior do que o previsto: não estava só em mutações por id, estava também nas **listagens**. Reproduzido com 3 tenants de demonstração, autenticado como master de um deles: `/admin/usuarios` devolvia os 11 usuários dos 3 grupos (e-mail, último login, 2FA, papéis, permissões), `/admin/estrutura` os 3 grupos, `/empresas` as 3 empresas e `/despesas` as 18 despesas — 6 de cada tenant; `/despesas?empresaId=<alheio>` e `/despesas/kpis?empresaId=<alheio>` entregavam contas a pagar nominais e totais do concorrente (conferidos contra `sum()` no banco). Causa: rotas que escapavam o escopo à mão com `papel === 'master' ? undefined`, tratando master como superusuário global — papel que é do DEV (ADR-013). Corrigido: 8 rotas reescritas sobre `escopoEmpresa`, guard único `podeAcessarEmpresa` em 62 pontos e, numa segunda varredura, 19 rotas por `:id` que confiavam no id — incluindo `DELETE` cross-tenant de item de estoque, cliente, fornecedor, receita, pedido, funcionário e operador de PDV. `[V — ADR-019, commits 00721d5/f139f47/6cf8d93]`
- **HIPÓTESE ORIGINAL (junho), agora resolvida:** ~~master desvinculado em rota só-`requireModulo` sem escopo de empresa: refutada p/ listagens (escopoEmpresa); não verificada p/ mutações por id. Validar varrendo POST/PUT/DELETE dos módulos `comModulo`.~~ A varredura foi feita; ver o item acima. `[V]`
- **Cobertura de regressão:** `multiempresa.test.ts` saiu de 11 para **35 casos** (conferido por execução em 2026-08-29) — antes só cobria admin × empresa **dentro** do mesmo grupo, e por isso a suíte ficou verde durante todo o período do vazamento. Os 20 casos da varredura do ADR-019 foram verificados **falhando** contra o código anterior; os demais chegaram nas passadas seguintes (estoque, agregados, white-label). `[V]`

---

## 13. Performance `[I/parcial]`

- **`authenticate` + 1 `mget` Redis por request autenticado** (blast radius global; master tem `empresaIds` = grupo inteiro → mget maior). `[V]`
- **Conciliação — candidatos sem filtro de data:** `montarCandidatos` carrega TODAS as despesas `Pago`/receitas `Recebida` do histórico e filtra em JS (`conciliacao.routes.ts:45-52`) → cresce com o histórico. `[V — achado]`
- **Tabelas append-only sem retenção:** `AuditLog`, `MovimentacaoEstoque`, `TransacaoBancaria`, `PedidoHistorico` crescem sem pruning. `[V]`
- **Re-renderizações/memória/CPU front:** **`[NV]`** (sem profiling).
- Índices DB parecem adequados ao acesso multi-tenant `[I]`.

---

## 14. Estado Atual do Projeto

- **Funcionando (verificado por execução em 2026-08-28):** Compras-motor com as 4 entradas, Conciliação (+auto), RBAC completo, Financeiro/Centro de Custo. Contagens reais (2026-08-29): shared **219**, API **282**, pdv-api **65**, web unit **10**, E2E **8**. `[V]`
- **Compras validado contra DOCUMENTO REAL** (2026-08-28): uma DANFE de fornecedor entrou pelo caminho do PDF e foi identificada corretamente — UF, CNPJ do emitente, série, número e competência conferidos contra o que está impresso na nota. O teste achou um bug: a DANFE imprime o indicador Entrada/Saída colado na chave (45 dígitos na linha), e a janela do offset 0 passava no DV **por acaso**, descrevendo uma nota impossível. Daí `chavePlausivel()` passar a exigir UF existente, mês 1-12 e modelo 55/65 além do DV — o dígito verificador sozinho não basta quando se PROCURA a chave dentro de um texto. `[V — commit 758db2e]`
- **Passada de white-label em 2026-08-29** (§9.6): 3 bugs funcionais atrás do que parecia só nomenclatura — card de estoque vazio para todo tenant não-churrascaria, donut de despesas monocromático em todo grupo novo, e cores por palavra-chave de carne no mobile. Junto, um vazamento de credencial na tela de login (§12). `[V — f7783b0, f0c86e1]`
- **CI verde em `develop`** desde 2026-08-27, depois de ~2 meses vermelho: o E2E quebrava por um rótulo de KPI obsoleto (`Receita hoje` virou `Receita` com os KPIs por período, ADR-017) somado ao rate limit de login derrubando um teste sem relação com auth. `[V — runs 33132027890 em diante]`
- **Parcial:** PDV (eventos ok, web inicial), Mobile (existe, profundidade `[NV]`), Faturamento (modelos sim, gateway não), Observabilidade (logs pino + health; sem métricas/alertas/tracing).
- **Quebrado:** nenhum. Suíte completa executada em 2026-08-29 (282/282 na API, 219/219 no shared, 65/65 no pdv-api, 10/10 no web) e CI verde no HEAD — run #21, os 4 jobs. `[V]`
- **Pendente:** troca de papel, frete no CMV, NF-e parcelada real, observabilidade do fail-open, cópia externa do backup, busca na SEFAZ (§1) e medição de custo da leitura por IA antes de abrir para todos os clientes.

---

## 15. Débito Técnico (priorizado)

**Alta**
- **Backup mora em um disco só.** A cópia externa existe no `scripts/backup.ps1`, mas só liga se `BACKUP_DIR_EXTERNO` estiver definido (`registrar-backup-diario.ps1 -BackupDirExterno ...`). Perder a máquina = perder banco **e** backup — P2 do `BACKUP_AUDIT.md`. `[V]`
- **Deploy é manual.** O runbook do `DEPLOY.md` está validado por execução, mas não há pipeline: nada automatiza build de imagem, publicação e rollback. `[V]`

**Resolvidos em ago/2026** (mantidos aqui como histórico)
- ~~CI dispara só em `main`~~ → roda em `main` e `develop`. `[V]`
- ~~Sem Dockerfile/imagem de produção~~ → Dockerfiles dos 4 serviços + `docker-compose.prod.yml` + `DEPLOY.md`. `[V]`
- ~~Restore não comprovadamente testado~~ → DR provado por execução em 2026-07-04 (`BACKUP_AUDIT.md` §3); `backups/` está no `.gitignore`. `[V]`
- ~~Vazamento multi-tenant~~ → ADR-019 (§12). `[V]`
- ~~README com contagens desatualizadas + referência órfã~~ → corrigido. `[V]`
- ~~`/export` sem RBAC de módulo~~ → `requireModulo` por rota nas 8 exportações (§12). `[V]`
- ~~Vocabulário da churrascaria no produto white-label~~ → §9.6; incluía 3 bugs funcionais e 1 credencial exposta. `[V]`

**Média**
- Observabilidade do fail-open de revogação inexistente (ADR-018) — **é o único achado de segurança ainda aberto**. `[V]`
- Retenção/pruning de tabelas append-only (AuditLog etc.). `[V]`
- `montarCandidatos` (conciliação) sem filtro de data → escala ruim. `[V]`
- Acoplamento de Redis no caminho autenticado (latência global). `[V]`
- **Custo por uso da leitura por IA sem medição.** É o único caminho do motor que gasta dinheiro por documento (`claude-opus-5`, imagem consome bem mais token que texto). A ordem das entradas já protege — a IA só é alcançada quando XML, chave e PDF falham —, mas não há limite por empresa nem telemetria de gasto. Medir antes de abrir para todos os clientes. `[V]`
- **Réplica do PDV acumula órfãos a cada `db:seed:demo -- --reset`**: o reset recria as empresas com ids novos e o CRM não pode limpar o banco do PDV (ADR-001), então as linhas antigas ficam (invisíveis no PDV, que filtra pelas empresas autorizadas). O seed imprime o `TRUNCATE` a rodar à mão. `[V]`

**Baixa**
- Matriz RBAC da UI não expõe ação `exportar` (backend aceita). `[V — turno anterior]`
- **Escopo npm `@churrascaria/*` e `Descongelamento`**: resíduos assumidos da origem, com motivo registrado em §9.6. Nenhum é visível ao cliente; viram trabalho quando houver razão melhor que estética. `[V]`
- **Contratos do Mobile escritos à mão** divergem da API sem o TypeScript perceber (§9 Mobile) — 5 bugs até agora. Mover para `packages/contracts` fecharia a classe inteira. `[V]`
- Edição de permissão só vale no próximo login (decisão consciente). `[V]`

---

## 16. Roadmap Técnico

**Curto prazo (homologação, sem features novas)**
1. Ligar a cópia externa do backup (`BACKUP_DIR_EXTERNO`) — é a única dívida Alta que sobrou.
2. Homologar ciclos (checklist ADR-018 + extrato real). **Compras já foi homologado
   contra documento real** em 2026-08-28 pelo caminho do PDF/chave (§14); falta
   exercitar a leitura por IA com uma NFS-e/foto de verdade e medir o custo por
   documento antes de liberar.
3. ~~Fechar o achado Médio barato: `/export` sob RBAC~~ — feito (§12). Sobrou a
   observabilidade do fail-open como único achado de segurança aberto.
4. ~~Corrigir trigger do CI para `develop`~~, ~~testar restore ponta a ponta~~ e ~~atualizar README~~ — feitos.

**Médio prazo (prontidão de produção)**
5. Observabilidade: logs estruturados + métricas (incl. fail-open) + alertas + tracing.
6. Pipeline de deploy/rollback automatizado (o runbook manual e as imagens já existem — `DEPLOY.md`).
7. Retenção/particionamento de tabelas append-only.
8. Conciliação operacional real (PIX com tarifa, cartão N→1, boleto) — orientado por métricas de uso.

**Longo prazo**
9. Governança: troca de papel/delegação/aprovações; gateway de pagamento (Asaas/MP).
10. Política contábil de frete no CMV; amadurecer PDV-web e Mobile.

---

## 17. Notas de manutenção deste documento

- Este arquivo é **memória permanente**: ao concluir uma frente, atualize §14/§15 e os ADRs (`ARCHITECTURE_DECISIONS.md`, fonte primária das decisões 001-019).
- **O que NÃO foi verificado nesta auditoria** (para um próximo passe): endpoints completos por módulo; telas do PDV-web (as do Mobile foram auditadas em 2026-08-29, §9); `npm audit`/`outdated`/dead-code; profiling de performance; conteúdo de `apps/landing`, `packages/ui`, `packages/contracts` (apenas propósito inferido); o arquivo `spec-driven-system.md` (referenciado, não localizado).
- Para verificação independente: `git log --oneline origin/develop`, `git show <hash>`, `npm run -w @churrascaria/api test`, Swagger em `/docs` (dev).
