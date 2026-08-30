# Handoff: Redesign do CRM — Companhia do Churrasco / Grupo Aurora

## Overview
Redesign completo de um sistema CRM/ERP interno do Grupo Aurora (Companhia do Churrasco, Johnny Rockets, Aurora Norte). O sistema gerencia estoque (câmaras frias, refrigerada, seco, bebidas), pedidos de compra/venda/transferência, finanças (despesas, receitas, relatórios por empresa), análise ABC de inventário, clientes, fornecedores, RH e administração master multi-tenant.

O redesign aplica um sistema visual dark warm professional unificado, substituindo a interface light atual por uma identidade premium estilo Linear/Stripe Dashboard, com densidade compacta, tipografia técnica e cor de destaque laranja que remete ao tema "churrasco".

---

## About the Design Files
Os arquivos neste pacote são **referências de design feitas em HTML** — protótipos navegáveis, totalmente interativos, mostrando aparência e comportamento pretendidos. **Não são código de produção para copiar diretamente.**

A tarefa é **recriar estes designs no ambiente real do CRM** (provavelmente Vue/Nuxt + Supabase, baseado em pistas das screenshots originais com `localhost:8080/master`, `/settings`, `/inventory/*`, `/financial/*` + abas de "CLI do Supabase" abertas no navegador), usando os padrões já estabelecidos no codebase.

Se o codebase ainda não existir ou estiver em estágio inicial, recomendamos **React + TypeScript + Tailwind CSS** (ou shadcn/ui) para implementação rápida e fidelidade alta ao protótipo.

---

## Fidelity
**Alta fidelidade (hifi).** Os mockups são pixel-perfect quanto a:
- Paleta de cores exata (em OKLCH para preservar tons quentes do dark warm).
- Tipografia (Geist + Geist Mono).
- Spacing, sizing, border-radius, sombras.
- Estados de hover, active, focus.
- Microinterações (animações de fade-in, spin, pulse).
- Todos os componentes UI (botões, badges, cards, KPIs, gráficos SVG).

O desenvolvedor deve **recriar a UI pixel-perfect** usando a biblioteca de componentes existente do codebase (Headless UI / shadcn / Naive UI / etc), aplicando os tokens de design listados abaixo.

---

## Tech Stack Sugerido (se ainda não definido)
- **Frontend**: React 18 + TypeScript + Vite (ou Next.js 14 App Router)
- **Estilização**: Tailwind CSS v3.4+ com tokens OKLCH customizados, ou CSS Modules com variáveis CSS
- **Componentes**: shadcn/ui (base) + Radix UI (primitives) — alinhados com a estética
- **Gráficos**: Recharts ou Visx (substituir os SVG handcrafted do protótipo)
- **Ícones**: Lucide React (matches 1:1 com o que usei)
- **Fontes**: Geist (next/font) ou Google Fonts CDN
- **Estado**: TanStack Query para data fetching, Zustand para UI state global
- **Roteamento**: React Router v6 ou Next.js App Router
- **Backend**: Supabase (já em uso pelo cliente, baseado nas screenshots)

---

## Design Tokens

### Cores (OKLCH — use exatamente estes valores)

#### Backgrounds (warm dark)
```css
--bg-0: oklch(0.155 0.006 50);   /* App background base */
--bg-1: oklch(0.185 0.008 50);   /* Card surface */
--bg-2: oklch(0.215 0.009 50);   /* Elevated surface (hover, inputs) */
--bg-3: oklch(0.245 0.010 50);   /* High-elevation (active states) */
```

#### Borders
```css
--bd-1: oklch(0.28 0.010 50);    /* Default border */
--bd-2: oklch(0.34 0.012 50);    /* Stronger border */
--bd-strong: oklch(0.42 0.014 50); /* Focus border */
```

#### Foreground (texto)
```css
--fg-0: oklch(0.97 0.005 80);    /* Texto primário (títulos, valores) */
--fg-1: oklch(0.85 0.008 70);    /* Texto regular */
--fg-2: oklch(0.65 0.010 60);    /* Texto secundário (labels) */
--fg-3: oklch(0.48 0.010 60);    /* Texto muted (subtitles, sublabels) */
--fg-4: oklch(0.38 0.010 60);    /* Texto desabilitado */
```

#### Accent (warm orange — opção padrão)
```css
--accent:        oklch(0.72 0.175 50);
--accent-hover:  oklch(0.78 0.175 50);
--accent-soft:   oklch(0.72 0.175 50 / 0.15);
--accent-fg:     oklch(0.16 0.01 50);
```

Alternativas de accent (oferecer via theme toggle se quiser):
- Red: `oklch(0.65 0.22 25)`
- Amber: `oklch(0.80 0.16 80)`
- Emerald: `oklch(0.70 0.15 155)`

#### Semantic (status)
```css
--success:      oklch(0.74 0.14 150);   --success-soft:  oklch(0.74 0.14 150 / 0.14);
--warning:      oklch(0.80 0.15 80);    --warning-soft:  oklch(0.80 0.15 80 / 0.14);
--danger:       oklch(0.68 0.20 25);    --danger-soft:   oklch(0.68 0.20 25 / 0.14);
--info:         oklch(0.72 0.13 240);   --info-soft:     oklch(0.72 0.13 240 / 0.14);
--violet:       oklch(0.70 0.16 290);   --violet-soft:   oklch(0.70 0.16 290 / 0.14);
```

### Border Radius
- `--r-sm: 6px` (botões, inputs, badges)
- `--r-md: 8px` (cards)
- `--r-lg: 10px` (cards grandes)
- `--r-xl: 14px` (modais)
- Pills/circles: `9999px`

### Tipografia
- **Família principal**: Geist (Google Fonts), weights 400/500/600/700
- **Família mono** (números, IDs, código): Geist Mono, weights 400/500/600
- **Letter-spacing global**: `-0.005em` (sutilmente tight)
- **Font feature settings**: `'cv11', 'ss01'` para Geist; `'tnum'` para todos números
- **Tamanhos**:
  - body base: 13px (compact density) / 13.5px (comfortable)
  - small/labels: 11.5px / 12px
  - uppercase labels: 10.5px / 11px com `text-transform: uppercase; letter-spacing: 0.05em;`
  - h1 (page title): 19px / weight 600 / letter-spacing -0.015em
  - h2 (section): 14px / weight 600
  - KPI value: 24px / weight 600 / mono / tabular-nums / letter-spacing -0.02em
  - KPI value grande (single-card focal): 28-32px

### Spacing scale (compact density)
- 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 32
- Card padding interno: 14-18px (header) / 16px (body)
- Gap entre cards do grid: 10-12px
- Page padding: 18px

### Heights (compact density)
- Button md: 30px / sm: 26px / lg: 36px
- Input: 30px
- Table row: ~42px (10px padding vertical)
- Sidebar item: 30px
- Top bar: 48px
- Sidebar brand area: 56px

### Sombras
- Card: nenhuma (uso de border 1px var(--bd-1))
- Modal: `0 20px 60px rgba(0,0,0,0.5)`
- Brand mark: `0 2px 6px oklch(0.72 0.18 50 / 0.3)`
- Botão accent: nenhuma (uso de cor sólida + border)

### Animações
```css
@keyframes pulse-dot {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.55; transform: scale(0.85); }
}
@keyframes fade-in {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes spin { to { transform: rotate(360deg); } }
```
Use `fade-in 0.18s ease-out` ao trocar de rota.
Use `pulse-dot 2s ease-in-out infinite` em itens "em processo" (descongelando).
Transições padrão: `all 0.12s ease` em botões, `border-color 0.12s, background 0.12s` em inputs.

---

## Layout Global

```
┌─────────────────────────────────────────────────────────────┐
│ Sidebar (224px expanded / 56px collapsed)  │ Main           │
│ ┌──────────────────────────────┐           │                │
│ │ Brand (Companhia + Aurora Norte) │           │ ┌────────────┐ │
│ │ ──── height: 56px ────       │           │ │ Topbar 48px│ │
│ ├──────────────────────────────┤           │ ├────────────┤ │
│ │ Search ⌘K (28px input)       │           │ │            │ │
│ ├──────────────────────────────┤           │ │ Screen     │ │
│ │ Nav Groups:                  │           │ │ content    │ │
│ │  - HOME                      │           │ │ padding:18 │ │
│ │  - FINANCEIRO                │           │ │            │ │
│ │  - ESTOQUE                   │           │ │ overflow:  │ │
│ │  - CRM                       │           │ │ auto       │ │
│ │  - SISTEMA                   │           │ │            │ │
│ ├──────────────────────────────┤           │ └────────────┘ │
│ │ User card (footer)           │           │                │
│ └──────────────────────────────┘           │                │
└─────────────────────────────────────────────────────────────┘
```

### Topbar
Esquerda: breadcrumb (`grupo / tela atual`)
Direita: search ⌘K (220px), bell com dot vermelho, plano badge (Enterprise), avatar+nome+chevDown

### Sidebar
- Brand: ícone flame em gradient (orange) 28x28 + nome "Companhia" + "Grupo Aurora" (muted)
- Botão sidebar toggle ao lado da brand
- Search bar (vai abrir command palette ⌘K)
- Grupos colapsáveis: HOME, FINANCEIRO, ESTOQUE, CRM, SISTEMA
- Cada item: ícone 15px + label + badge opcional (tone + texto)
- Item ativo: bg `--bg-3`, ícone em `--accent`, barra vertical 2px à esquerda em `--accent`
- Hover: bg `--bg-2`, color `--fg-1`
- User card no rodapé: avatar (com crown badge se master) + nome + plano + botão logout

---

## Screens / Views

### 1. Dashboard (Visão Geral) — `/`
**Propósito**: home screen com KPIs do dia, gráficos de movimentação e alertas.

**Layout**:
- Header: "Visão Geral" + subtitle "Bom dia, {firstName} — quinta-feira, 14 de maio"
- Actions: Tabs segmented (Hoje/Semana/Mês/Ano) + botão data + refresh
- 4 KPIs em grid (Receita Hoje, Despesas Hoje, Lucro Líquido, Pedidos Abertos) — cada um com label uppercase, valor em mono tabular, sub com trend up/down e ícone tonalidade
- Grid 2fr/1fr: BarChart "Movimentação financeira" (12 meses, success/danger) + Donut "Carnes mais utilizadas" (6 categorias) com legenda lateral
- Grid 2fr/1fr: "Itens mais movimentados" (5 linhas, cada uma com rank chip, nome, entradas/saídas em verde/vermelho, sparkline, total) + "Alertas recentes" (lista com ícone tonal + título + desc + tempo)

### 2. Painel Master — `/master`
**Propósito**: admin global multi-tenant, gestão de usuários e estrutura.

**Layout**:
- Header com ícone shield (accent), "Painel Master", subtitle "Grupo Aurora — administração global do CRM"
- Actions: Exportar + Convidar usuário (primary)
- 4 KPIs: Total Usuários, Master, Aguardando, Ativos 30d
- Grid 1fr/280px:
  - Tabela de usuários (Usuário com avatar+nome+email / Empresas / Unidades / Módulos / Papel / Ações)
  - Card lateral "Estrutura do Grupo" com seções: Empresas (badges info), Unidades (badges success), Módulos (badges accent), Plano (Enterprise crown), Próx. cobrança, Uso de armazenamento (progress bar)
- Tabs: Usuários (count 8) / Permissões / Estatísticas

### 3. Configurações — `/settings`
**Propósito**: preferências do usuário e sistema.

**Layout**:
- Sidebar interna 200px (Perfil, Notificações, Segurança, Empresas, Integrações, Faturamento, Avançado)
- Área principal: cards empilhados
  - "Perfil do Usuário": Email (readonly), Nome, Empresa principal, Fuso — 2 colunas
  - "Notificações": rows com toggle (Push, Lembrete de vencimento, Dias de antecedência [select indent], Alertas email)
  - "Segurança": 2FA toggle, Sessões ativas, Senha

### 4. Inventário — `/inventory`
**Propósito**: overview consolidado.

**Layout**:
- 4 KPIs (Total itens, Baixo estoque, Movimentações 7d, Valor inventariado)
- Grid 1/1: Donut carnes + AreaChart entradas vs saídas (7 dias) com legenda
- Grid 2/1: Itens mais movimentados + Resumo por estoque (lista clicável de Câmara Fria/Refrigerada/Seco/Bebidas com mini progress)

### 5. Câmara Fria — `/inventory/camara-fria`
**Propósito**: estoque de congelados — visão de cards (grid responsivo).

**Layout**:
- Header com ícone snowflake (info color), actions: Escanear QR, Transferir Itens, Histórico, Novo item
- Stats inline: badge "38 tipos" + badge danger "31 baixo estoque"
- Input search + filter select
- Grid `repeat(auto-fill, minmax(280px, 1fr))` de cards:
  - Card com border-top 2px (danger se baixo, success se ok)
  - Nome em 13px bold
  - Badges (categoria com tonalidade — Bovina=danger, Aves=warning, Embutidos=success / local FOR ou JN com info-dot / "Baixo" danger se status=baixo)
  - More button (•••) topo direito
  - Divisor + linha "Quantidade" (28px mono bold em cor de status) e "Mínimo" (mono muted)
  - Progress bar tonalizada
  - Footer: botões "Editar" + "Descongelar" (se action existir, com fundo warning-soft) + ícone trash

### 6. Câmara Refrigerada — `/inventory/camara-refrigerada`
**Propósito**: processo de descongelamento.

**Layout**:
- Header com ícone thermometer (warning), actions: Histórico, Atualizar
- Stats: "100 itens descongelando" / "99 em processo" / "1 prontos"
- Grid 1/1: Card "Descongelando" (border-left warning, valor 99) + Card "Prontos" (border-left success, valor 1)
- Botões largos: "Marcar todas como prontas" (success) + "Retirar todas da câmara" (danger)
- Lista de items: card com ícone snowflake (pulsing) ou check, nome + badges status+local, "Início: timestamp", quantidade direita, botão de ação (Marcar Pronto / Retirar)

### 7. Estoque Seco, Bebidas, Descartáveis — tabela genérica
**Propósito**: itens não perecíveis em formato tabela densa.

**Layout**:
- Header com ícone (package/bottle/trash, tons warning/accent/violet)
- Stats inline: count + low stock badge
- Search + filter
- Tabela: Item / Categoria / Local / Quantidade (right, mono, color status) / Mínimo (right, mono muted) / Status (badge dot) / Estoque (progress bar 80px) / Ações (edit/trash)

### 8. Análise ABC — `/inventory/abc`
**Propósito**: classificação Pareto.

**Layout**:
- Header ícone barChart (violet), actions: Atualizar, Classificar agora (primary)
- Tabs underline (não segmented): Visão Geral / Produtos (count) / Recomendações / Configurações
- **Visão Geral**: 3 cards (Classe A danger top-border / B warning / C success), cada um com count, valor R$ k, percentual e progress bar. Abaixo, gráfico de Pareto custom (barras + linha cumulativa accent) com legendas inferiores.
- **Produtos**: card com toolbar (search + filter classe + sort), tabela (Produto / Classe badge / Custo unit / Demanda anual / Valor total / Distribuição progress 100px / Ações)
- **Recomendações**: 3 cards lado a lado (border-top tonalizada por classe), cada um com título tone, descrição, 3 linhas de stats (Frequência/Safety stock/Prioridade) com ícones tonais, e seção "Ações Recomendadas" com checks tonais
- **Configurações**: card com 3 campos (Classe A range / B / C)

### 9. Pedidos — `/inventory/pedidos`
**Layout**:
- 6 KPIs em grid: Pendentes, Processando, Enviados, Entregues, Receita total, Receita hoje
- Tabs segmented com count (Todos/Rascunhos/Pendentes/Aprovados/Processando/Enviados/Entregues)
- Tabela: Número (mono) / Tipo (badge — Compra info, Venda success, Transferência accent) / Cliente/Fornecedor / Data (mono) / Status (badge dot tonal) / Pagamento (badge — Pago success, Não pago danger, N/A neutral) / Total (mono bold right) / Ações

### 10. Despesas — `/financial/despesas`
**Layout**:
- Header com ícone trendingDown (danger), actions: Filtros toggle, Exportar PDF, Nova despesa (primary)
- 5 KPIs: Total, Pagas, Pendentes, Atrasadas, Juros aplicados (cada uma com count de despesas como sub)
- Card filtros expansível: Buscar + Empresa select (180px) + Categoria + Status
- **Banner danger** (background danger-soft, border tonal): "5 despesas atrasadas de meses anteriores" + valor + botão "Ver atrasadas"
- Tabela: Data / Descrição (bold) / Empresa (badge tone por empresa) / Categoria (badge — Fixas=violet, Insumos=danger, Variáveis=success) / NF (mono muted ou —) / Status (badge dot) / Valor (mono right bold) / Ações (Edit/Anexar/Marcar pago se !=pago/Trash)

### 11. Receitas — `/financial/receitas`
**Layout**:
- Header ícone trending (success), Nova receita primary
- 4 KPIs (Total, Hoje com trend up, Ticket médio, Cresc. mensal)
- Card de filtros (Buscar + Empresa + Categoria)
- Card "Lista de receitas" com tabela: Data / Empresa (badge tonal) / Categoria (badge success) / Valor (right, success color, "+ R$ ...") / Recebido em (badge success dot com data) / Ações

### 12. Relatórios — `/financial/relatorios`
**Layout**:
- Header ícone fileText, actions: período select / tipo relatório select / Exportar PDF primary
- 4 KPIs com trend (Total Receitas success / Total Despesas danger / Lucro Líquido accent / Margem Lucro info)
- Grid 2/1: Card "Evolução Mensal" com gráfico de 3 linhas (receitas success / despesas danger / lucro accent dashed) + Card "Distribuição de Despesas" Donut por categoria com legenda %
- Grid 1/1: "Receitas por empresa" (linhas com dot color + nome + valor + progress + %) + "Indicadores do período" (lista key-value: Saldo, Total recebido, Total pago, A receber, A pagar, ROI estimado)

### 13. Empresas (Companhia/Aurora Norte/Johnny) — `/financial/[empresa]`
**Layout**:
- Header ícone building (cor primary da empresa), subtitle "Análise financeira detalhada"
- Action: pills de unidades (apenas Companhia: Cariri / Fortaleza)
- Tabs período (Hoje/Semana/Mês/Ano) + botão Personalizado
- 4 botões largos em grid 1/1/1/1: Relatório Mensal (active = bg primary, text white) / Análise de Custos / Projeções / Comparativo
- 6 KPIs: Receita Total (success trend) / Saldo anterior (warning) / Despesas (danger) / Pagas (success) / Lucro Líquido (accent) / CMV % (info)
- Grid 2/1: BarChart evolução + Donut distribuição despesas

### 14. Clientes — `/crm/clientes`
**Layout**:
- 4 KPIs (Clientes ativos / PF / PJ / Ticket médio)
- Tabela: Cliente (avatar+nome+email) / Segmento (badge PF success / PJ accent) / Contato (mono) / Ticket médio (mono right) / Última compra / Ações

### 15. Fornecedores — `/crm/fornecedores`
**Layout**:
- 4 KPIs (Fornecedores / Volume 30d / Crédito A / Categorias)
- Tabela: Fornecedor (ícone truck + nome) / Categoria / Cidade / Score (badge Crédito A success/B warning/C danger) / Último pedido / Volume 30d / Ações

### 16. RH / Equipe — `/crm/rh`
**Layout**:
- 4 KPIs (Funcionários / Folha mensal / Em férias / Turnover 12m com trend down success)
- Tabela: Colaborador (avatar+nome) / Cargo / Unidade (badge info) / Desde / Status (Ativo success / Em férias warning) / Salário (mono right) / Ações

### 17. Alertas — `/inventory/alertas`
**Layout**:
- 4 KPIs (Críticos danger / Atenção warning / Informativos info / Total)
- Lista de cards com border-left 3px tonal: ícone tonal + nome + badge severidade + tipo / texto "Vence em X dias" + data mono / valor right / botão "Ver detalhes" + close

---

## Componentes UI (Reusable)

### Button
**Variants**: `primary` (accent bg + accent-fg text), `default` (bg-2 + fg-0), `ghost` (transparent + fg-1), `outline` (transparent + border bd-2), `danger` (danger-soft bg + danger fg), `success` (success-soft bg + success fg)

**Sizes**: `sm` (26px, 12px font), `md` (30px, 12.5px), `lg` (36px, 13px), `icon` (30x30), `iconSm` (26x26)

**Props**: `icon` (leading), `suffix` (trailing), `children`

**Hover**: 
- primary → accent-hover bg
- default/outline → bg-3
- ghost → bg-2

### Badge
**Tones**: `neutral`, `success`, `warning`, `danger`, `info`, `accent`, `violet`

**Props**: `tone`, `dot` (5px circle), `soft` (filled bg vs outlined)

**Styles**: 2px 7px padding, 4px radius, 11px font, weight 500

### KPI
4 elementos verticais: 
1. Label uppercase 11px muted
2. Icon 26x26 rounded com soft bg + tone color (top-right)
3. Value 24px mono tabular weight 600 em tone color
4. Sub line: trend arrow + valor (success se up, danger se down) + texto muted

### Card
`bg-1` background, `bd-1` border 1px, `8px` border-radius. Transition border-color + background 0.12s.

### Tabs
**Segmented** (default): inline-flex com bg-1 background, padding 3px, gap 2px, 26px buttons. Item ativo: bg-3 + fg-0 + weight 500. Inativo: transparent + fg-2. Suporta `count` badge (10.5px mono).

**Underline**: 36px tall, border-bottom accent 2px no ativo, fg-0 ativo / fg-2 inativo.

### Input
30px height, bg-1, border bd-1, 6px radius. Icon prefix opcional (cor fg-3, gap 7). Focus: border-color bd-strong.

### Select
Mesma chrome do input, native `<select>` com SVG chevDown custom à direita.

### Toggle (switch)
32x18 default, 26x14 small. Off: bg-3. On: accent. Knob 14x14 (ou 10x10) branco com transição 0.15s.

### Avatar
Tamanho variável (default 28px). Iniciais (2 chars) com bg+fg colorpicked por hash do nome (uma de 5 tonalidades soft). Crown badge bottom-right se role=master (12x12 warning).

### Progress bar
4px height (default), `bg-3` background, valor preenchido em cor configurável, transição width 0.3s.

### Spark
SVG inline 70-80px wide, 28px tall. Path stroke + fill opacity 0.15. Cor configurável.

### Modal
Backdrop preto 50% + blur 4px. Container max 480px, bg-1, border bd-2, 12px radius, shadow 0 20px 60px black. Header com title + close X. Body scrollable. Footer com botões direita.

### Empty State
Centered. Icon 44x44 bg-2 + fg-3. Título 13 weight 500. Hint 12 muted. Action botão opcional.

---

## Custom Charts (substituir por Recharts no real)

### Donut
Círculo de fundo bg-2 + arcos coloridos com strokeDasharray, gap 2px entre segments, rotate -90deg.

### AreaChart
Path stroke 1.75px + path filled opacity 0.18. Suporta dual series. Y-ticks dashed bd-1 a cada 25%.

### BarChart
Dual bars (success rec / danger desp) lado a lado por grupo, rx 1, width ~12px.

### ThreeLineChart (relatórios)
3 paths: Receitas (success solid) / Despesas (danger solid) / Lucro (accent dashed 4 3). Dots 2.5px nos pontos rec e desp.

### Pareto
Bars tonalizadas por classe ABC + linha cumulativa accent com dots brancos com border accent.

---

## Mock Data
O arquivo `data.jsx` contém todos os mock data agrupados (users, camaraFria, refrigerada, bebidas, estoqueSeco, pedidos, receitas, despesas, abcRecs, abcProducts, empresasFin, evolucaoMensal, alertas, fornecedores, clientes).

**Importante**: o desenvolvedor deve substituir esse mock pelo Supabase / API real, mantendo a estrutura.

Schema tentativo das tabelas principais (Supabase):
- `users` (id, name, email, role: 'master'|'admin'|'manager'|'staff', empresas_access, unidades_access, modulos_access, active)
- `empresas` (id, name, parent_group)
- `unidades` (id, name, empresa_id)
- `modulos` (id, name)
- `inventory_items` (id, name, category, location, quantity, min_quantity, status, expiry_date)
- `pedidos` (id, numero, tipo, parte, data, status, pagamento, total, items[])
- `receitas` (id, date, empresa_id, categoria, valor, recebido_em)
- `despesas` (id, date, descricao, empresa_id, categoria, valor, status, nf, juros)
- `clientes` (id, name, email, tel, segmento, ticket_medio, ultima_compra)
- `fornecedores` (id, name, categoria, cidade, credit_score, last_order_date, volume_30d)
- `funcionarios` (id, name, cargo, unidade_id, salario, since, status)

---

## Interações & Comportamento

### Navegação
- Click em item da sidebar → rota muda + screen renderiza com `fade-in 0.18s`
- Sidebar toggle: 224px ↔ 56px, transition width 0.18s
- Quando recolhida, brand fica centralizado, search some, items mostram só ícones com tooltip, grupos viram apenas um separador horizontal, botão expand aparece na lateral direita -11px

### Topbar
- Bell tem dot vermelho se há notificações
- Avatar dropdown (não implementado, mas deve abrir: Perfil, Conta, Trocar empresa, Logout)
- Search ⌘K deve abrir command palette modal (implementar via cmdk lib)

### Estados interativos
- **Hover row tabela**: bg-2
- **Hover card lista**: bg-2
- **Botão hover**: ver Button hover acima
- **Sidebar item hover (não ativo)**: bg-2 + fg-1

### Tabs
- Click muda content area
- Segmented: animation snappy (transition 0.12s)

### Forms / Modais (não totalmente especificado no protótipo, implementar conforme padrão)
- "Novo item", "Nova despesa", "Nova receita" → abrir modal com form
- "Convidar usuário" → modal com email + role select + escope (empresas/unidades/módulos)
- "Editar" em qualquer linha → modal pre-populado

### Toggle states
- Câmara Refrigerada: "Marcar como Pronto" → muda status do item para 'pronto', ícone snowflake (pulsing) vira check, botão vira "Retirar"

### Filtros
- Mudança em qualquer select/input de filtro → atualizar lista imediatamente (client-side ou refetch)
- Search input com debounce 250ms se servidor

---

## Acessibilidade
- Todos os botões com ícone-only precisam de `title` ou `aria-label`
- Contraste mínimo 4.5:1 entre fg-1 e bg-1 (já está em ~7:1)
- Focus rings visíveis: usar `outline: 2px solid var(--accent); outline-offset: 2px` nos focus states
- Tabela: `<th scope="col">`, considerar `<caption>` invisível para screen readers
- Modal: focus trap + Esc para fechar
- Toggle: usar `role="switch"` + `aria-checked`

---

## Responsividade
O protótipo atual foi desenhado para **desktop 1920×1080** (uso interno). Para mobile (se solicitado):
- Sidebar → drawer com overlay
- KPI grids → empilhar 2 cols → 1 col conforme breakpoints
- Tabelas → cards mobile ou scroll horizontal com sticky first column
- Topbar → esconder breadcrumb, manter search + bell + avatar

Breakpoints sugeridos: 640 (sm) / 1024 (md) / 1280 (lg) / 1536 (xl)

---

## Assets
- **Fontes**: Geist + Geist Mono via Google Fonts (CDN ou self-host)
- **Ícones**: Lucide Icons (lucide-react no React) — mapeamento direto:
  - home, layoutDashboard, snowflake, thermometer, package, wine (bottle), trash, shoppingCart, barChart3, lineChart, bell, users, user, truck, briefcase, settings, shield, logout, search, plus, check, x, chevronDown, chevronUp, chevronRight, arrowUp, arrowDown, trendingUp, trendingDown, refreshCw, dollarSign, receipt, fileText, alertCircle, alertTriangle, info, clock, calendar, qrCode, panelLeft, edit2, eye, moreHorizontal, download, filter, paperclip, crown, flame, building2, layers, box, send, zap, link, star, history
- **Logo/Brand**: usar flame icon em gradient `linear-gradient(135deg, accent, oklch(0.58 0.18 30))` 28x28 rounded 7px com soft shadow

---

## Arquivos neste pacote

| Arquivo | Descrição |
|---|---|
| `CRM.html` | HTML principal, carrega todos os scripts |
| `app.jsx` | Router + tweaks + topbar |
| `sidebar.jsx` | Sidebar component + nav config |
| `primitives.jsx` | Button, Badge, Card, KPI, Input, Select, Tabs, PageHeader, Toggle, Avatar, Empty, Spark, Progress, Modal |
| `icons.jsx` | Set completo de ícones SVG (Lucide-style) |
| `data.jsx` | Mock data para todas as telas |
| `screens-overview.jsx` | Dashboard, Painel Master, Configurações |
| `screens-inventory.jsx` | Inventário, Câmaras, Estoque Seco, Bebidas, ABC, Pedidos |
| `screens-financial.jsx` | Despesas, Receitas, Relatórios, Empresas |
| `screens-other.jsx` | Clientes, Fornecedores, RH, Alertas, Descartáveis |
| `tweaks-panel.jsx` | Painel de tweaks (pode ignorar — só pro design exploration) |

---

## Como abrir o protótipo
Abrir `CRM.html` direto no navegador (ou servir com `python -m http.server 8000`). Não tem build step — é React via UMD + Babel standalone.

Navegue clicando na sidebar para ver todas as 17+ telas. Abra o painel "Tweaks" no canto inferior direito para experimentar variações de cor de destaque e tipografia.

---

## Notas finais para o desenvolvedor

1. **Use o protótipo como fonte da verdade visual.** Se algo no design system existente do codebase conflitar com o protótipo, **estenda o design system** ao invés de degradar o design. O cliente quer essa estética nova.

2. **OKLCH é compatível** com Chrome/Safari/Firefox atuais (2023+). Se precisar de fallback para browsers antigos, gerar hex via PostCSS `@csstools/postcss-oklab-function`.

3. **Performance**: 17 telas pesadas devem usar code-splitting por rota (React.lazy + Suspense ou Next.js App Router segmentos).

4. **Estado de loading**: o protótipo não mostra estados de loading. Usar skeleton screens com `bg-2` shimmer.

5. **Dark-only por agora.** Mas deixar tokens em CSS vars facilita um light mode futuro — só inverter os tokens `--bg-*` e `--fg-*`.

6. **Multi-tenant**: o sistema é multi-empresa (Aurora Norte, Johnny, Cia Churrasco) com unidades (Fortaleza, Juazeiro). O painel Master controla esses escopos via Supabase RLS provavelmente. Manter coluna `empresa_id` em quase todas as tabelas e filtrar por contexto.

7. **Sidebar collapsed state** deve persistir em localStorage (`'sidebar-collapsed': boolean`).

8. **Period/filters** em telas como Dashboard, Despesas, Receitas — guardar na URL (`?period=mes&empresa=Cariri`) para deep-linking.

---

**Dúvidas durante a implementação?** O HTML é completamente browseable — abra o devtools e inspecione qualquer elemento para ver os valores exatos de spacing, cor, e estrutura.
