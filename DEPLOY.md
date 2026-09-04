# DEPLOY — Perseu

> Runbook de instalação, atualização e **rollback**. Todo o procedimento abaixo foi
> executado e validado em 2026-08-18 (evidências na seção 8). Complementa:
> `BACKUP_AUDIT.md` (recuperação de desastre) e `ARCHITECTURE_DECISIONS.md`.

## 1. O que sobe

| Serviço | Imagem | Porta host | Observação |
| --- | --- | --- | --- |
| `web` | build de `apps/web` (nginx) | **80** (`WEB_PORT`) | CRM; faz proxy `/api` → `api` |
| `pdv-web` | build de `apps/pdv-web` (nginx) | **8080** (`PDV_WEB_PORT`) | PDV; proxy `/api` → `pdv-api` |
| `api` | build de `apps/api` (node+tsx) | — (interna) | CRM API :3001 |
| `pdv-api` | build de `apps/pdv-api` | — (interna) | PDV API :3002 |
| `api-migrate` | mesma imagem da `api` | — | roda `prisma migrate deploy` e sai |
| `postgres` | postgres:16-alpine | — (interna) | volume `postgres_data` |
| `redis` | redis:7-alpine | — (interna) | volume `redis_data` |

**As APIs não são publicadas no host** — só alcançáveis pela rede interna, via o proxy
`/api` de cada front (mesma origem ⇒ sem CORS e sem superfície exposta).

## 2. Pré-requisitos

- Docker Engine + Compose v2 (validado com 29.4.3)
- Portas 80 e 8080 livres (ou ajuste `WEB_PORT`/`PDV_WEB_PORT`)
- Um `.env.producao` preenchido (ver passo 3)

## 3. Primeira instalação

```bash
git clone <repo> && cd perseu
cp .env.producao.example .env.producao
# Gere segredos fortes (a API RECUSA subir em produção com JWT_SECRET fraco):
openssl rand -base64 48   # → JWT_SECRET
openssl rand -base64 48   # → JWT_REFRESH_SECRET
nano .env.producao        # preencha senha do banco, FRONTEND_URL, etc.

docker compose -f docker-compose.prod.yml --env-file .env.producao up -d --build
```

O que acontece: postgres sobe → o script `scripts/postgres-init/` cria o banco `pdv`
→ `api-migrate` e `pdv-api-migrate` aplicam as migrações de **cada** banco → `api`/`pdv-api`
sobem → nginx dos fronts sobe.

> O `postgres-init` só **cria** o banco `pdv`, vazio. As migrações dele vêm do serviço
> `pdv-api-migrate`, que roda até o fim e sai; o `pdv-api` só sobe depois do sucesso dele.
> Sem esse serviço o compose fica 6/6 healthy (o healthcheck é `/health/live`, e a
> conexão abre porque o banco existe) e a primeira query do caixa estoura
> `relation "..." does not exist`. Por isso o smoke test abaixo toca uma rota que lê
> tabela de verdade, não só `/health`.

**Criar o usuário dono da plataforma (DEV):** preencha `PLATFORM_OWNER_EMAIL` e
`PLATFORM_OWNER_PASSWORD` no `.env.producao` **antes** da primeira subida. Depois do
1º login: troque a senha, ative 2FA e **remova as duas linhas** do arquivo (ADR-013).

## 4. Deploy de atualização

```bash
git pull                       # ou: git checkout <tag>
docker compose -f docker-compose.prod.yml --env-file .env.producao up -d --build
```

Compose recria só os serviços cujo build mudou. As migrações rodam automaticamente
(`api-migrate`) **antes** da API subir. Downtime observado: poucos segundos por serviço.

> **Antes de qualquer deploy com migração, faça backup:** `.\scripts\backup.ps1`
> (ou `pg_dump`). Migrações do Prisma são **forward-only** — ver seção 6.

### 4.1 Adotar o `PDV_JWT_SECRET` (chave própria do PDV — ADR-001)

Instalação existente sobe sem essa variável e continua funcionando: o `pdv-api` cai no
`JWT_SECRET` do CRM e **avisa no boot** (`[segurança] PDV assinando com a MESMA chave do
CRM`). Funciona, mas é degradação — com chave única, um token do CRM ao menos *verifica*
no PDV (a forma do payload é o que o barra hoje).

Para adotar:

```bash
openssl rand -base64 48        # → PDV_JWT_SECRET
nano .env.producao             # acrescente a linha PDV_JWT_SECRET=<valor gerado>
docker compose -f docker-compose.prod.yml --env-file .env.producao up -d --build pdv-api
```

> ⚠️ **Todo operador é deslogado.** Os tokens de caixa em circulação foram assinados com a
> chave antiga e param de valer no instante em que o `pdv-api` reinicia. Escolha uma janela
> com o caixa fechado — no meio de uma venda, o operador perde a tela e refaz o login (a
> venda em si não se perde: ela só é gravada no `POST /vendas`, que falharia com 401 e
> pode ser refeita). Confirme depois que o aviso sumiu do log:
> `docker compose -f docker-compose.prod.yml logs pdv-api | grep segurança`

## 5. Verificação pós-deploy (smoke test)

```bash
docker compose -f docker-compose.prod.yml --env-file .env.producao ps   # todos "healthy"
curl -fsS http://localhost/api/health/ready     # {"status":"ok","deps":{"postgres":"ok","redis":"ok"}}
curl -fsS -o /dev/null -w '%{http_code}\n' http://localhost/            # 200 (SPA do CRM)
curl -fsS http://localhost:8080/api/health      # {"status":"ok","service":"pdv-api","db":"ok"}
```
Depois, no navegador: login + abrir uma tela de cada módulo crítico
(Compras, Conciliação, Financeiro).

## 6. Rollback

**Código (rápido, seguro):**
```bash
git checkout <tag-ou-commit-anterior>
docker compose -f docker-compose.prod.yml --env-file .env.producao up -d --build
```

**Banco (atenção):** `prisma migrate deploy` é **forward-only** — não existe "desfazer
migração". Se a versão nova alterou o schema de forma incompatível, voltar o código
**não** volta o banco. Nesse caso o rollback é por **restore**:

```powershell
.\scripts\restore.ps1 -Dump .\backups\<PASTA>\perseu.dump -Banco perseu
```
…e só então subir a versão antiga. Por isso: **backup imediatamente antes de todo
deploy que contenha migração** (`apps/api/prisma/migrations/` alterado no diff).

Regra prática: mudanças de schema **aditivas** (coluna nova opcional, tabela nova) são
rollback-safe só no código; **destrutivas** (drop/rename/NOT NULL) exigem restore.

## 7. Operação

```bash
# logs
docker compose -f docker-compose.prod.yml --env-file .env.producao logs -f api
# reiniciar um serviço
docker compose -f docker-compose.prod.yml --env-file .env.producao restart api
# rodar migrações manualmente
docker compose -f docker-compose.prod.yml --env-file .env.producao run --rm api-migrate
# shell no banco
docker exec -it perseu-postgres-1 psql -U <POSTGRES_USER> -d perseu
```

**Backup em produção:** os scripts em `scripts/*.ps1` são Windows/Docker-Desktop. Em
servidor Linux, agende o equivalente via cron:
`docker exec perseu-postgres-1 pg_dump -U <user> -d perseu -Fc > /backups/...`
— e **defina um destino externo** (P2 do `BACKUP_AUDIT.md`).

## 8. Decisões e evidências

- **Runtime = `tsx`, não `node dist/`.** `packages/shared` resolve para `src/*.ts` pelo
  exports map, então o output do `tsc` não é auto-contido: `node dist/server.js` falha
  com `ERR_UNSUPPORTED_DIR_IMPORT` (verificado). `tsx` é o mesmo runtime já exercitado
  por dev e pelos 242 testes. Trocar por bundle (esbuild) é otimização, não bloqueador.
  Por isso `tsx` é **dependency** (não devDependency) das duas APIs.
- **`npm ci --workspace`:** nem tudo é hoisted (ex.: `@fastify/multipart` fica em
  `apps/api/node_modules`); as imagens copiam a raiz **e** o `node_modules` do workspace.
- **nginx com resolver dinâmico:** o upstream é resolvido em runtime (`resolver 127.0.0.11`),
  então o front sobe mesmo com a API fora do ar e reaprende o IP após restart —
  sem isso o nginx morre no boot com `host not found in upstream`.
- **Validado nesta ordem** (stack do zero, banco vazio): build das 4 imagens → migrações
  `exit=0` ("All migrations have been successfully applied", 46 tabelas) → bancos
  `perseu` + `pdv` criados → **6/6 serviços healthy** em ~20s → CRM `/` e rota SPA
  200 → `/api/health/ready` `postgres:ok, redis:ok` → PDV `/api/health` `db:ok`.

## 9. Limitações conhecidas (não resolvidas aqui)

- **Sem TLS/HTTPS**: coloque um proxy reverso (Caddy/Traefik/nginx) ou um LB com
  certificado na frente. `FRONTEND_URL` deve ser a URL pública (usada em CORS e nos
  links de convite).
- **Sem pipeline de CD**: o deploy é manual (`git pull` + `up -d --build`) no servidor.
- **Imagens não publicadas em registry**: build acontece no servidor. Publicar em
  GHCR/ECR e versionar por tag é o próximo passo natural.
- **Observabilidade**: sem métricas/alertas/tracing (ver `PROJECT_MASTER_CONTEXT.md` §15).
- **Backup em Linux**: os scripts atuais são PowerShell (ver seção 7).
