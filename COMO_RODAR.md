# Como rodar o projeto (Windows)

O sistema tem **2 produtos independentes** que sobem juntos:

| App | URL | O que é |
| --- | --- | --- |
| **CRM (gestão)** | http://localhost:5173 | Produtos, estoque, financeiro, relatórios, usuários, operadores |
| **PDV (caixa)** | http://localhost:5174 | Frente de caixa / vendas |
| **Landing (site)** | http://localhost:5175 | Página comercial pública (planos + formulário de demonstração) |
| CRM API | http://localhost:3001 | Backend do CRM |
| PDV API | http://localhost:3002 | Backend do PDV |
| Postgres | localhost:5432 | Banco (via Docker) |
| Redis | localhost:6379 | Fila de eventos (via Docker) |

> A landing é opcional no dia a dia — suba quando quiser mexer no site:
> `npm run dev -w @churrascaria/landing` (precisa da CRM API de pé para planos/leads).

---

## Pré-requisitos (instalar uma vez)

1. **Node.js 20+** — https://nodejs.org
2. **Docker Desktop** — https://www.docker.com/products/docker-desktop
   (precisa estar **aberto e verde** antes de subir o projeto)

---

## Primeira vez (setup — só na 1ª execução)

Abra o **PowerShell** na pasta do projeto (`C:\Users\oyh01\Projetos\churrascaria-system`) e rode, na ordem:

```powershell
# 1. Instalar dependências (todas as apps de uma vez)
npm install

# 2. Subir banco + redis
docker compose up -d

# 3. Criar os bancos extras (o PDV usa banco próprio)
docker exec churrascaria-postgres psql -U churrascaria -d churrascaria -c "CREATE DATABASE pdv;"

# 4. Aplicar as migrações e gerar os clients
cd apps\api      ; npx prisma migrate deploy ; npx prisma generate ; cd ..\..
cd apps\pdv-api  ; npx prisma migrate deploy ; npx prisma generate ; cd ..\..
```

> Os bancos de **teste** (`churrascaria_test`, `pdv_test`) só são necessários para rodar `npm test`. Crie-os igual ao passo 3 trocando o nome, se for rodar testes.

---

## Rodar no dia a dia (toda vez)

### Opção A — script automático (recomendado)

Na pasta do projeto, no PowerShell:

```powershell
.\start-dev.ps1
```

Isso sobe o Docker e abre **4 janelas** (uma por app, com os logs ao vivo).
Aguarde ~15s e acesse **http://localhost:5174** (PDV) e **http://localhost:5173** (CRM).

Para **parar**:

```powershell
.\stop-dev.ps1
```

> Se aparecer "execução de scripts desabilitada", rode uma vez:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` e confirme com `S`.

### Opção B — manual (4 terminais)

Abra **4 abas/janelas** de PowerShell na pasta do projeto e rode **uma coisa em cada**:

```powershell
# Terminal 1 — CRM API
cd apps\api      ; npx tsx src/server.ts

# Terminal 2 — PDV API
cd apps\pdv-api  ; npx tsx src/server.ts

# Terminal 3 — CRM Web
cd apps\web      ; npx vite

# Terminal 4 — PDV Web
cd apps\pdv-web  ; npx vite
```

(O Docker — passo `docker compose up -d` — precisa estar de pé antes.)

---

## Acessar

- **PDV (caixa):** http://localhost:5174 — entra com **código do operador + PIN**
  (ex.: operador `1001` "Lucas Caixa" com o PIN que você definiu no CRM).
- **CRM (gestão):** http://localhost:5173 — entra com seu usuário master do CRM.
  - Cadastrar operadores de caixa e papéis: **Painel Master → Operadores**.
  - Ligar "exigir cliente/CPF" na venda: **Estrutura → (empresa) → Automações → PDV**.

---

## Parar tudo

```powershell
.\stop-dev.ps1            # para os 4 apps
docker compose stop       # (opcional) para o banco/redis também
```

---

## Problemas comuns

| Sintoma | Causa | Solução |
| --- | --- | --- |
| `Can't reach database server at localhost:5432` | Docker Desktop fechado | Abra o Docker Desktop, espere ficar verde, rode `docker compose up -d` |
| `Port 3001/3002/5173/5174 already in use` | App já rodando | `.\stop-dev.ps1` e suba de novo |
| Página abre mas dá erro de API | API ainda subindo ou caída | Veja a janela da API; confira http://localhost:3001/health e http://localhost:3002/health (deve dizer `"status":"ok"`) |
| PDV não mostra produtos | Catálogo ainda não sincronizou | No CRM, **Painel Master → sincronizar PDV** (backfill) publica produtos/clientes/operadores |
| "execução de scripts desabilitada" | Política do PowerShell | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |

---

## Saúde rápida (checar se está tudo no ar)

```powershell
foreach ($p in 3001,3002,5173,5174) { if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) { "$p UP" } else { "$p DOWN" } }
```
