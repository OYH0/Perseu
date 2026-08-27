# Sistema de Gestão — Churrascaria

Monorepo Turborepo com:
- `apps/api` — Fastify + Prisma + Postgres + Redis + BullMQ
- `apps/web` — Vite + React 18 + TypeScript + TanStack Query
- `packages/shared` — funções puras de negócio (validadas por 209 testes Vitest)
- `packages/config` — tsconfigs compartilhados

## Setup inicial (uma vez)

```bash
# 1. Infra
docker compose up -d

# 2. Dependências
npm install

# 3. Banco
cp apps/api/.env.example apps/api/.env
cd apps/api
npm run db:migrate   # aplica migrations versionadas
```

## ⚠️ Banco: dados reais ou demo

O sistema **persiste tudo no Postgres**. Há dois modos de iniciar:

### Modo demo (com dados de exemplo)

```bash
cd apps/api
npm run db:seed
```

Cria **3 empresas (Cia. do Churrasco / Camerino / Johnny Rockets)**, ~30 itens de estoque, 6 pedidos, 9 receitas, 10 despesas (incluindo atrasadas), 6 funcionários. Útil para ver o sistema com volume realista. **Login:** `lucas@grupocamerino.com.br` / `Churrasco@2026`.

> Esses dados são reais no banco (linhas em `Receita`, `Despesa`, etc) — você pode editá-los/excluí-los normalmente pela UI.

### Modo produção (banco limpo)

```bash
cd apps/api
npm run db:reset            # apaga TUDO + re-aplica migrations
npm run db:seed:vazio       # pergunta interativamente: nome empresa, e-mail, senha
```

Cria apenas 1 empresa + 1 unidade + 1 usuário master com os dados que você informar. Tudo o mais você cadastra via interface.

## Rodar

```bash
# Em terminais separados:
cd apps/api && npm run dev    # API em :3001 (Swagger em /docs)
cd apps/web && npm run dev    # Web em :5173
```

## Testes

```bash
npm run -w @churrascaria/shared test     # 209 testes unit (21 arquivos) — sem banco
npm run -w @churrascaria/api test        # 242 testes integração (37 arquivos)
npm run -w @churrascaria/pdv-api test    #  65 testes integração PDV (9 arquivos)
npm run -w @churrascaria/web test        #   9 testes unit do front (1 arquivo)
npm run -w @churrascaria/web test:e2e    #   7 testes E2E Playwright (exige API :3001 + web :5173 no ar)
```

Contagens conferidas em 2026-08-27 (suítes acima executadas, todas verdes; a E2E precisa
dos serviços no ar). Rodar um arquivo ou um caso:

```bash
npm run -w @churrascaria/api test -- tests/compras.test.ts
npm run -w @churrascaria/api test -- -t "trecho do nome do caso"
```

Bancos de teste: `churrascaria_test` (CRM) e `pdv_test` (PDV), separados do dev e criados
manualmente (`CREATE DATABASE`) + `npx prisma migrate deploy` apontando para eles.
Configurado em `tests/setup.ts`, que **aborta** se o banco alvo não tiver `test` no nome.
Os testes de integração rodam em processo único (serial) — não rode duas suítes em paralelo.

## Estrutura multi-empresa

- Usuário Master vê todas as empresas do grupo
- Admin: apenas empresas atribuídas
- Staff: apenas a unidade designada + módulos específicos

A **empresa ativa** aparece no topbar e pode ser trocada via dropdown — a preferência é persistida em `UserPreference.empresaPadraoId`.

## Specs

Os arquivos de teste em `packages/shared/src/**/*.test.ts` referenciam seções de uma spec
(§4.1, §13.1, etc) que **não está versionada** neste repositório. As fontes de verdade em uso
são `ARCHITECTURE_DECISIONS.md` (ADRs), `PROJECT_MASTER_CONTEXT.md` (mapa técnico) e `CLAUDE.md`.
