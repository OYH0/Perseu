# syntax=docker/dockerfile:1
# ============================================================================
#  PDV Web (React + Vite) → build estático servido por nginx, com proxy /api.
#  Contexto de build = RAIZ do monorepo:
#      docker build -f apps/pdv-web/Dockerfile -t perseu-pdv-web .
#
#  O build da imagem roda apenas `vite build` (sem `tsc -b`): o typecheck é
#  responsabilidade do CI, e evitar o tsc aqui dispensa o `prisma generate`
#  (os tipos do Prisma só são necessários para checagem, não para o bundle).
# ============================================================================
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json           apps/api/
COPY apps/pdv-web/package.json       apps/pdv-web/
COPY apps/pdv-api/package.json       apps/pdv-api/
COPY apps/pdv-web/package.json       apps/pdv-web/
COPY apps/landing/package.json       apps/landing/
COPY apps/mobile/package.json        apps/mobile/
COPY packages/shared/package.json    packages/shared/
COPY packages/contracts/package.json packages/contracts/
COPY packages/config/package.json    packages/config/
RUN npm ci --workspace @churrascaria/pdv-web --include-workspace-root
COPY packages/ ./packages/
COPY apps/pdv-web/ ./apps/pdv-web/
RUN cd apps/pdv-web && npx vite build

FROM nginx:1.27-alpine AS runtime
COPY apps/pdv-web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/pdv-web/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null 2>&1 || exit 1
