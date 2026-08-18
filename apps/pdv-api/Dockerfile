# syntax=docker/dockerfile:1
# ============================================================================
#  API do PDV (Fastify + Prisma). Contexto de build = RAIZ do monorepo:
#      docker build -f apps/pdv-api/Dockerfile -t perseu-pdv-api .
#
#  Runtime = tsx (NÃO `node dist/`): packages/shared resolve para src/*.ts pelo
#  exports map, então o bundle de tsc não é auto-contido — `node dist/server.js`
#  falha com ERR_UNSUPPORTED_DIR_IMPORT. tsx é o mesmo runtime já exercitado por
#  dev e pelos testes. Trocar por bundle (esbuild) é otimização, não bloqueador.
# ============================================================================
FROM node:20-alpine AS deps
WORKDIR /app
# openssl: exigido pelo query engine do Prisma no Alpine
RUN apk add --no-cache openssl
# Manifests de TODOS os workspaces — npm ci valida o lockfile contra eles.
COPY package.json package-lock.json ./
COPY apps/pdv-api/package.json           apps/pdv-api/
COPY apps/web/package.json           apps/web/
COPY apps/pdv-api/package.json       apps/pdv-api/
COPY apps/pdv-web/package.json       apps/pdv-web/
COPY apps/landing/package.json       apps/landing/
COPY apps/mobile/package.json        apps/mobile/
COPY packages/shared/package.json    packages/shared/
COPY packages/contracts/package.json packages/contracts/
COPY packages/config/package.json    packages/config/
RUN npm ci --workspace @churrascaria/pdv-api --include-workspace-root
# garante o diretório: nem todo workspace tem node_modules local (depende do
# hoisting), e um COPY de caminho inexistente quebraria o build
RUN mkdir -p /app/apps/pdv-api/node_modules

FROM node:20-alpine AS runtime
WORKDIR /app
RUN apk add --no-cache openssl
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY packages/ ./packages/
COPY apps/pdv-api/ ./apps/pdv-api/
# node_modules hoisted (raiz) + os do workspace (nem tudo sobe: conflito de versão
# mantém pacotes como @fastify/multipart em apps/pdv-api/node_modules)
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/pdv-api/node_modules ./apps/pdv-api/node_modules
# Client do Prisma para a plataforma da imagem (não reaproveita o do host)
RUN cd apps/pdv-api && npx prisma generate
# Usuário não-root
RUN addgroup -S app && adduser -S app -G app && chown -R app:app /app
USER app
EXPOSE 3002
# Healthcheck usa o endpoint de liveness já existente
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3002/health/live').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
WORKDIR /app/apps/pdv-api
CMD ["npx", "tsx", "src/server.ts"]
