# Camerino — App Mobile (Android & iOS)

App nativo em **Expo (React Native) + expo-router + TypeScript**, reutilizando a lógica de
`packages/shared` e consumindo a **mesma API real** (`apps/api`) do sistema web.

Implementa o design mobile do handoff (5 abas + drill-ins), com tema dark e accent laranja.

## Telas

| Aba / rota          | Conteúdo                                                             | Dados (API real)                        |
| ------------------- | ------------------------------------------------------------------- | --------------------------------------- |
| **Início** (`/`)    | Saudação, hero de receita, KPIs 2×2, gráfico receitas×despesas, atalhos, alertas | `/dashboard/kpis`, `/dashboard/grafico-financeiro`, `/estoque/resumo`, `/alertas` |
| **Estoque**         | Hub: KPIs, lista de tipos de estoque, donut de carnes               | `/estoque/resumo`, `/estoque/kpis`, `/estoque/carnes-mais-usadas` |
| `estoque/[slug]`    | Drill-in: itens do tipo com filtros por categoria                   | `/estoque/itens?tipoEstoque=`           |
| **Pedidos**         | Chips de status + cards de pedido                                   | `/pedidos`                              |
| **Financeiro**      | Saldo do período, evolução, resumo, despesas recentes              | `/dashboard/kpis`, `/despesas`, `/despesas/kpis` |
| **Perfil**          | Usuário, seletor de empresa ativa, configurações, sair             | (sessão local + `/auth`)                |
| `alertas`           | Drill-in: lista completa de alertas                                 | `/alertas`                              |

## Pré-requisitos

- A **API** precisa estar rodando: na raiz do monorepo, `npm run dev` (sobe API em `:3001` e web).
  A API escuta em `0.0.0.0:3001`, então é acessível pelo celular na mesma rede.
- Node 20+ e o app **Expo Go** instalado no celular (Android/iOS), ou um emulador.

## Rodar em desenvolvimento

```bash
cd apps/mobile
npx expo start            # abre o Metro + QR Code
# pressione "a" para Android emulador, ou escaneie o QR no Expo Go (celular físico)
```

A URL da API é **descoberta automaticamente** a partir do host do Metro
(`Constants.expoConfig.hostUri`) → `http://<ip-do-PC>:3001`. Funciona em emulador
Android e em device físico na mesma Wi-Fi sem configuração.

Para fixar manualmente (ex.: API em outro host), defina antes de subir:

```bash
EXPO_PUBLIC_API_URL=http://192.168.0.50:3001 npx expo start
```

## Build de produção

- **Android (APK/AAB)** — pode ser feito no Windows:
  ```bash
  npx eas build --platform android
  ```
- **iOS (IPA)** — não exige Mac usando o build na nuvem da Expo:
  ```bash
  npx eas build --platform ios
  ```
  (requer conta Expo + credenciais Apple; o **EAS Build** compila iOS na nuvem).

## Login

Use as mesmas credenciais do sistema web (ex.: o usuário master do grupo). O token JWT é
guardado com `expo-secure-store` e renovado automaticamente (refresh) no 401.

## Arquitetura

```
app/                     # rotas (expo-router)
  _layout.tsx            # providers (QueryClient, Auth) + gate de autenticação
  login.tsx
  (tabs)/                # 5 abas com tab bar flutuante customizada
  estoque/[slug].tsx     # drill-in de itens
  alertas.tsx
src/
  theme.ts               # tokens (paleta do mockup)
  icons.tsx              # mapa de ícones → lucide-react-native
  ui.tsx                 # primitivos (Badge, Card, KPI, ListRow, TopBar, Donut, Bars…)
  api.ts                 # axios + secure-store + refresh
  auth.tsx               # contexto de autenticação
  data.ts                # hooks react-query ligados à API
  format.ts / sev.ts     # helpers
```
