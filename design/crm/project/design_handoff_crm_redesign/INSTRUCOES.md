# Instruções para enviar ao Claude Code

## Passo 1 — Baixe este pacote
Clique no botão de download no chat para receber o `.zip` deste folder.

## Passo 2 — Descompacte dentro do seu projeto
Coloque o folder `design_handoff_crm_redesign/` na raiz do seu projeto (ou em `docs/`).

## Passo 3 — Abra o terminal na pasta do seu projeto e rode o Claude Code

```bash
cd seu-projeto
claude
```

## Passo 4 — Use este prompt no Claude Code

Cole o prompt abaixo na primeira mensagem do Claude Code. Ele lê todos os arquivos de referência sozinho.

---

```
Quero que você implemente o redesign completo do nosso CRM seguindo
EXATAMENTE o design pronto em ./design_handoff_crm_redesign/

Antes de escrever qualquer código, faça isto:

1. Leia o README.md completo do folder de handoff. Ele tem:
   - Stack sugerido
   - Todos os design tokens (cores OKLCH, tipografia, spacing, radius)
   - Especificação de cada uma das 17 telas
   - Componentes UI reutilizáveis com variantes/sizes/states
   - Mock data schema (que devo mapear para Supabase)
   - Interações e comportamento esperado

2. Abra o CRM.html no navegador para ver o protótipo funcionando.
   É um React-via-CDN, é só abrir o arquivo. Navegue pelas telas
   clicando na sidebar.

3. Inspecione com devtools sempre que precisar saber valor exato de
   spacing, cor, tamanho — todos os elementos são inspecionáveis.

4. Os arquivos .jsx do handoff são REFERÊNCIA. Não copie literalmente —
   recrie no nosso stack (React + TypeScript + Tailwind + shadcn/ui,
   ou o que já temos).

5. Comece pelos design tokens em tailwind.config + CSS vars globais.
   Depois os componentes primitives (Button, Badge, Card, KPI, Input,
   Select, Tabs, Toggle, Avatar, Progress, Modal). Depois a Sidebar
   + Topbar + layout. Por último as telas — uma de cada vez.

6. Use Lucide React para ícones (mapeamento no README seção Assets).
   Use Recharts ou Visx para gráficos (substituindo os SVG handcrafted).

7. Mantenha fidelidade pixel-perfect. Tons OKLCH são intencionais —
   não converta para hex/HSL sem necessidade.

8. Antes de começar, me mostre seu plano de implementação dividido
   em fases (tokens → primitives → layout → telas), e estime quantas
   PRs vai render.

Pergunte antes de seguir se tiver qualquer dúvida sobre a estética,
estrutura de dados ou padrões a usar.
```

---

## Dicas para o Claude Code

- Se seu projeto **já tem componentes** (Button, Card, etc), peça pro Claude Code **estender** os existentes ao invés de criar do zero. Os tokens OKLCH no README vão para o seu `tailwind.config.ts` ou `globals.css`.

- Se você usa **Vue/Nuxt**: o prompt acima funciona, só peça para "adaptar a recreação para Vue 3 + script setup + Pinia + UnoCSS/Tailwind" (ou o que tiver no seu stack).

- Se quer **fazer por partes**: rode o Claude Code várias vezes, uma para cada fase. Ex: "Implemente apenas os design tokens e o componente Button seguindo o handoff" → revisa → "Agora implemente o KPI e o Card" → e por aí vai.

- O Claude Code aceita ser **interrompido**. Se ele começar a destoar do design, mande "olhe screen X do protótipo de novo, está diferente do que você fez".

## Arquivos neste pacote

- **README.md** — especificação completa (~28k caracteres) com tudo que o dev precisa
- **CRM.html** — abrir no browser pra ver o protótipo rodando
- **app.jsx** — código de referência do router + layout
- **sidebar.jsx** — sidebar completa com nav groups
- **primitives.jsx** — todos os componentes UI
- **icons.jsx** — set de ícones (Lucide-style)
- **data.jsx** — schemas dos mocks (vira o Supabase schema)
- **screens-*.jsx** — implementação de cada tela
- **tweaks-panel.jsx** — painel de tweaks (ignorar na implementação real)
