# 🌐 Landing Page — Perseu (#67)

Site comercial da plataforma. **Projeto independente** — não é tela do CRM nem do módulo DEV.

## Stack

Vite + HTML/CSS/TypeScript **sem framework**: HTML pré-renderizado (SEO real),
zero JS de framework (Lighthouse 95+), apenas dois pontos dinâmicos:

1. **Planos** — o HTML traz o catálogo estático (funciona sem JS/API); o `main.ts`
   atualiza com os planos reais via `GET /public/planos`.
2. **Formulário de demonstração** — `POST /public/leads` salva o lead no CRM
   (visível em 🌎 Plataforma → Leads). Honeypot anti-spam + rate limit no backend.

## Rodar

```powershell
npm run dev -w @churrascaria/landing   # http://localhost:5175 (proxy /api -> :3001)
npm run build -w @churrascaria/landing # build estático em dist/
```

## Produção

- Servir `dist/` em qualquer CDN/estático (Vercel, Cloudflare Pages, Nginx).
- Apontar `/api` (reverse proxy) para a CRM API **ou** definir `VITE_API_URL` no build.
- Na CRM API, definir `LANDING_URL=https://seudominio` para liberar o CORS.
- **Trocar o domínio placeholder `perseu.app`** em: `index.html` (canonical/OG),
  `roadmap/privacidade/termos.html`, `public/sitemap.xml`, `public/robots.txt`.
- Gerar `public/og.png` (1200×630) — screenshot do hero resolve.

## Estrutura (preparada para crescer)

```
index.html        # página principal (hero, produtos, benefícios, planos, demo, FAQ)
roadmap.html      # roadmap público (Mobile etc.)
privacidade.html  # LGPD — modelo, revisar com jurídico
termos.html       # termos de uso — modelo, revisar com jurídico
src/styles.css    # design tokens + componentes (dark premium)
src/main.ts       # planos dinâmicos + form de lead + nav mobile
public/           # robots.txt, sitemap.xml, favicon.svg
```

Futuro (mesmo padrão, sem retrabalho): `blog/index.html`, `ajuda/`, `docs/`,
`portal/` — cada um vira mais um input MPA no `vite.config.ts`.
