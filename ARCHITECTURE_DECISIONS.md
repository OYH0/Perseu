# Architecture Decision Records — Ecossistema CRM + PDV

> Registro das decisões arquiteturais **já implementadas** neste monorepo.
> Cada ADR segue: **Contexto → Decisão → Consequências → Onde no código**.
> Objetivo: garantir que novos clientes (ex.: PDV Mobile Android/iOS) nasçam
> alinhados às regras já consolidadas na API e no Web — sem reimplementar regra
> de negócio de forma divergente.

| Item | Valor |
| --- | --- |
| Status do PDV Web | Operação real (saiu de MVP) |
| Última atualização | 2026-08-27 |
| Formato | [ADR](https://adr.github.io/) leve |

## Mapa rápido do sistema

```
                 ┌─────────────────────────┐        ┌─────────────────────────┐
                 │           CRM            │        │           PDV            │
                 │  (dono dos cadastros)    │        │  (operação de caixa)     │
                 ├─────────────────────────┤        ├─────────────────────────┤
  apps/api   →   │ Fastify  :3001  DB churr.│        │ Fastify  :3002  DB pdv   │ ← apps/pdv-api
  apps/web   →   │ React    :5173          │        │ React    :5174          │ ← apps/pdv-web
  apps/mobile→   │ Expo (CRM)              │        │ (PDV Mobile — futuro)    │
                 └───────────┬─────────────┘        └───────────┬─────────────┘
                             │   eventos (BullMQ / Redis)        │
                             │   eco.crm-para-pdv  ───────────►  │  (catálogo, clientes, operadores, empresas)
                             │   eco.pdv-para-crm  ◄───────────  │  (venda, cancelamento, caixa, cliente.criado)
                             └───────────────────────────────────┘
```

- **Bancos separados**: `perseu` (CRM) e `pdv` (PDV). Testes: `perseu_test` e `pdv_test`.
- **Contratos compartilhados**: `packages/contracts` (`@perseu/contracts`) — única superfície de acoplamento.

---

## ADR-001 — CRM e PDV são produtos independentes

**Status:** Aceito e implementado.

**Contexto.** O PDV precisa operar no balcão com internet instável e evoluir em ritmo
próprio (caixa, impressão, supervisor), enquanto o CRM concentra cadastros, financeiro
e relatórios. Acoplar os dois no mesmo app/banco travaria escala e operação offline.

**Decisão.** PDV e CRM são **produtos separados**: aplicação, deploy, porta e **banco de
dados próprios**. Nenhum serviço acessa as tabelas do outro. O PDV **não é** uma aba,
rota, menu ou componente dentro do CRM.

**Consequências.**
- Cada lado migra seu schema isoladamente (Prisma por app; o PDV gera o client em
  `apps/pdv-api/generated/prisma` para não colidir com `@prisma/client` do CRM).
- Integração só por eventos + contratos (ADR-002).
- O PDV legado que existia dentro do CRM foi **removido** após paridade.

**Onde no código.** `apps/api/*` (CRM), `apps/pdv-api/*` + `apps/pdv-web/*` (PDV),
`apps/*/prisma/schema.prisma` (datasources distintas).

---

## ADR-002 — Comunicação exclusivamente por eventos versionados

**Status:** Aceito e implementado.

**Contexto.** Com bancos separados, é preciso sincronizar dados sem chamadas síncronas
nem acesso cruzado a tabelas, mantendo baixo acoplamento.

**Decisão.** Toda troca CRM ⇄ PDV passa por **eventos** num barramento (BullMQ sobre
Redis), com **envelope e payloads validados por Zod** em `@perseu/contracts`.
Duas filas unidirecionais:
- `eco.crm-para-pdv` (`FILA_CRM_PARA_PDV`): `produto.upsert`, `produto.removido`,
  `cliente.upsert`, `empresa.upsert`, `operador.upsert`, `operador.removido`.
- `eco.pdv-para-crm` (`FILA_PDV_PARA_CRM`): `venda.realizada`, `venda.cancelada`,
  `caixa.aberto`, `caixa.fechado`, `cliente.criado`.

**Consequências.**
- Envelope padrão `Evento{ id, tipo, versao, ocorridoEm, payload }` (`criarEvento`).
- **Idempotência** no consumidor via tabela `EventoProcessado` (id do evento) — eventos
  podem chegar "ao menos uma vez".
- Versionamento permite evoluir payloads sem quebrar o consumidor.
- O barramento é **best-effort** no CRM (falha de publish nunca derruba a request).

**Onde no código.** `packages/contracts/src/events.ts`,
`apps/api/src/eventos/{publisher,consumer}.ts`,
`apps/pdv-api/src/eventos/{bus,consumer,outbox}.ts`.

---

## ADR-003 — O CRM é o dono dos cadastros; o PDV replica

**Status:** Aceito e implementado.

**Contexto.** Dados mestres (produtos, clientes, operadores, empresas) precisam de uma
única fonte de verdade para evitar divergência e duplicidade.

**Decisão.** O **CRM é o owner**. O PDV mantém **réplicas locais** alimentadas por
eventos e **nunca grava direto** nos dados mestres do CRM. Quando o PDV precisa criar um
cadastro (ex.: cliente no caixa), ele emite um evento (`cliente.criado`) e o **CRM decide**
(cria ou concilia) e **republica** `cliente.upsert` — o PDV apenas sincroniza.

**Consequências.**
- Réplicas no PDV: `ProdutoPdv`, `ClientePdv`, `OperadorPdv`, `EmpresaPdv`.
- Deduplicação de cliente é responsabilidade do dono: o CRM concilia por **CPF/CNPJ
  normalizado** (só dígitos) e associa ao existente em vez de duplicar (ADR-008).
- Fidelidade (pontos, cashback, nível) vive no CRM e flui via `cliente.upsert`.

**Onde no código.** `apps/api/src/eventos/aplicar-cliente.ts` (conciliação),
`apps/pdv-api/src/eventos/consumer.ts` (aplica réplicas),
`apps/pdv-api/src/modules/clientes/clientes.service.ts` (cria local + emite).

---

## ADR-004 — PDV é offline-first

**Status:** Aceito e implementado.

**Contexto.** Restaurantes e lojas operam com internet instável; a venda **não pode**
depender do CRM estar online no ato.

**Decisão.** O PDV vende a partir das **réplicas locais** e grava a venda + um registro de
**outbox** na **mesma transação**. Um worker drena o outbox para o barramento; se estiver
offline, acumula e reenvia quando a conexão volta (entrega "ao menos uma vez", idempotente
no CRM).

**Consequências.**
- Tabela `EventoOutbox` no PDV; worker `drenarOutbox` (a cada 5s) + drenagem imediata.
- Baixa/estorno de estoque é **otimista na réplica**; o CRM reconcilia republicando
  `produto.upsert` com o valor autoritativo.
- Indicador de sincronização no caixa (🟢 sincronizado / 🟡 sincronizando / 🔴 offline)
  via `GET /sync/status`.

**Onde no código.** `apps/pdv-api/src/eventos/outbox.ts`,
`apps/pdv-api/src/modules/vendas/vendas.service.ts`, `apps/pdv-web` (`OfflineBadge`).

---

## ADR-005 — Autenticação do operador e Supervisor PIN

**Status:** Aceito e implementado.

**Contexto.** Cada operação precisa ser atribuível a um operador (auditoria) e ações
sensíveis precisam de governança contra fraude.

**Decisão.**
- **Operador**: login por **código + PIN** → **JWT** próprio do PDV
  (`{ sub, nome, tenantId, empresas }`, 12h). O operador vem **sempre do token**, nunca do
  corpo da requisição. O PDV **nunca exibe** todas as empresas — só as autorizadas.
- **Supervisor PIN**: um operador pode ser `supervisor`. Ações críticas exigem um
  **token de aprovação curto (3 min)** emitido por `POST /auth/supervisor`, amarrado a
  **(ação + loja + supervisor)** e validado no servidor. Ações protegidas:
  `desconto` (acima do limite), `cancelar_venda`, `fechar_caixa` (diferença grande),
  `reabrir_caixa`.

**Consequências.**
- `@fastify/rate-limit` no login e no `/auth/supervisor` (10/min).
- A aprovação é **enforced no backend** (não é só UI): a venda/caixa rejeita com
  `403 code: supervisor_requerido` quando falta autorização.
- A identidade do supervisor é **carimbada** no registro (ex.: `Venda.supervisorNome`,
  `Caixa.supervisorNome`, `Venda.cancelSupervisor`).

**Onde no código.** `apps/pdv-api/src/auth/{auth,auth.routes}.ts`
(`assinarAprovacao`/`verificarAprovacao`), enforce em `vendas.service.ts` e `caixa.service.ts`.

---

## ADR-006 — Impressão desacoplada (Print Service)

**Status:** Aceito e implementado (web + rede); nativo planejado.

**Contexto.** O cupom precisa sair em ambientes diferentes (navegador, Windows, futuros
apps Android/iOS) e por hardware variado (térmica de rede, USB, Bluetooth).

**Decisão.** Uma **camada Print Service** isola *como* se imprime do *fluxo* da venda.
Cada loja configura uma ou mais impressoras (`Impressora`), e cada cupom é registrado
(`Cupom`) com status para **auditoria e reimpressão**. Hoje:
- `browser` → o pdv-web imprime via `window.print()` (iframe oculto, bobina 80mm);
- `esc_pos_tcp` → o pdv-api envia ESC/POS por TCP/IP à impressora de rede.

Futuro (apps nativos): `esc_pos_usb` / `esc_pos_bluetooth` seguem o **mesmo contrato**.

**Consequências.**
- Decisão de imprimir é por loja + forma de pagamento (ex.: Pix não imprime, dinheiro sim)
  e por modo (`auto` / `perguntar` / `nao`), com nº de vias e tipo de documento.
- "Última venda → Reimprimir cupom" sempre disponível (papel acabou / falhou).

**Onde no código.** `apps/pdv-api/src/modules/impressao/*`
(`print.service.ts`, `cupom.ts`, `impressoras.routes.ts`), `apps/pdv-web/src/print.ts`.

---

## ADR-007 — Nunca apagar dados financeiros/operacionais

**Status:** Aceito e implementado.

**Contexto.** Auditoria e conciliação fiscal exigem rastro imutável; apagar venda/pedido/
receita inviabiliza investigação e abre brecha para fraude.

**Decisão.** Cancelamento é **mudança de status**, nunca `DELETE`:
`Venda.status = cancelada`, `Pedido.status = Cancelado`, `Receita.status = Cancelada` — com
**quem, quando, motivo e supervisor** registrados. Estoque é estornado via **ledger**
(`MovimentacaoEstoque` tipo `entrada`, motivo `estorno`), não por sobrescrita.

**Consequências.**
- Toda operação registra `operatorId`, `companyId`, `tenantId` e timestamp.
- Trilhas dedicadas: `PedidoHistorico` (CRM), `LogCaixa` (bloqueio/troca/reabertura),
  `Cupom` (impressões/reimpressões), `Caixa.comprovante` (snapshot do fechamento).
- Guardas de teste **abortam** se o nome do banco não contém "test" (proteção contra rodar
  reset em banco real).

**Onde no código.** `apps/api/src/eventos/aplicar-venda-cancelada.ts`,
`apps/pdv-api/src/modules/{vendas,caixa}/*`, `apps/*/tests/*` (guarda de `resetDb`).

---

## ADR-008 — Conciliação por id de correlação e CPF normalizado

**Status:** Aceito e implementado.

**Contexto.** Com bancos separados, é preciso correlacionar entidades entre os dois lados
de forma robusta (sem buscas frágeis por texto) e evitar duplicidade de clientes.

**Decisão.**
- A venda do PDV gera um `vendaId`; o CRM grava `origemVendaId` no `Pedido` **e** na
  `Receita`. O cancelamento encontra o que estornar por esse id (não por descrição).
- Para cliente novo, o CRM **honra o id gerado no PDV** quando é realmente novo (mantém o
  vínculo da venda) e **deduplica por CPF/CNPJ normalizado** (só dígitos) quando já existe.

**Consequências.**
- CPF/telefone são gravados **apenas com dígitos**; a formatação fica na tela.
- Idempotência do cancelamento também por status (`Cancelado` não reprocessa).
- Limitação conhecida: dedup compara dígitos exatos; dados legados formatados de forma
  divergente podem escapar (migração de normalização é evolução futura).

**Onde no código.** `apps/api/src/eventos/aplicar-venda.ts` e `aplicar-venda-cancelada.ts`
(origemVendaId), `aplicar-cliente.ts` + `clientes.service.ts` (`soDigitos`, dedup).

---

## ADR-009 — Multi-tenant com isolamento por empresa

**Status:** Aceito e implementado.

**Contexto.** Um grupo tem várias lojas; um operador só pode atuar nas lojas autorizadas e
nunca ver dados de outras.

**Decisão.** Escopo por `empresaId`/`grupoId` em todas as leituras sensíveis. No PDV,
`autorizadoNaEmpresa(req, empresaId)` barra acesso a loja não autorizada (HTTP 403); o
JWT carrega só as lojas permitidas. No CRM, consultas filtram pelas empresas do usuário
quando `empresaId` não é informado.

**Consequências.** Operações de venda, caixa, cliente, impressora validam a loja do token
antes de agir. Testes de isolamento garantem que admin de uma empresa não vê outra.

**Onde no código.** `apps/pdv-api/src/auth/auth.ts` (`autorizadoNaEmpresa`), rotas do PDV,
`apps/api/src/**` (escopo por empresa).

---

## ADR-010 — Monorepo (Turborepo + npm workspaces)

**Status:** Aceito e implementado.

**Contexto.** Apps independentes precisam compartilhar contratos e config sem acoplar
funcionalidade, e rodar tarefas de forma consistente.

**Decisão.** Monorepo com `apps/*` e `packages/*`. Compartilhamento é só de
**organização/código** (contratos, config), **não** de funcionalidade. `packages/contracts`
e `packages/shared` resolvem direto do `src` (exports map) — sem passo de build.

**Consequências.** Cada app builda/testa isolado; o contrato é a fronteira explícita.

**Onde no código.** `package.json` (workspaces), `turbo.json`, `packages/contracts`,
`packages/shared`, `packages/config`.

---

## Referência operacional (para novos clientes, ex.: PDV Mobile)

**Portas / bancos.** CRM api `:3001` (DB `perseu`) · pdv-api `:3002` (DB `pdv`) ·
CRM web `:5173` · pdv-web `:5174`. Testes: `perseu_test` / `pdv_test`.

**Endpoints PDV (todos exigem JWT do operador, exceto `/health`, `/lojas`, `/sync/status`):**
- `POST /auth/login` · `POST /auth/supervisor`
- `GET /produtos` · `GET/POST /clientes` · `GET /lojas`
- `POST /vendas` · `GET /vendas/ultima` · `GET /vendas/:id/cupom` ·
  `POST /vendas/:id/imprimir` · `POST /vendas/:id/cupom/confirmar` · `POST /vendas/:id/cancelar`
- `POST /caixa/abrir` · `GET /caixa/aberto` · `POST /caixa/:id/movimento` ·
  `POST /caixa/:id/fechar` · `POST /caixa/:id/bloquear` · `POST /caixa/:id/assumir` ·
  `GET /caixa/:id/log` · `GET /caixa/ultimo-fechado` · `POST /caixa/:id/reabrir`
- `GET/POST/PUT/DELETE /impressoras`

**Ações que exigem token de supervisor** (`POST /auth/supervisor` com `acao`):
`desconto` · `cancelar_venda` · `fechar_caixa` · `reabrir_caixa`.

**Parâmetros (env, defaults sensatos — configuração por loja é evolução futura):**
`PDV_DESCONTO_LIMITE_PCT=10` · `PDV_DIFERENCA_LIMITE=20` ·
`JWT_SECRET` · `REDIS_HOST`/`REDIS_PORT` · `DATABASE_URL`.

**Regras que o cliente Mobile DEVE respeitar (não reimplementar diferente):**
1. Operador sempre do token; nunca enviar nome do operador no corpo.
2. Mostrar só lojas autorizadas; loja única → abre direto.
3. Nada de `DELETE` em venda/pedido/receita — usar status.
4. Desconto acima do limite, cancelamento, fechamento com diferença grande e reabertura
   exigem token de supervisor obtido em `/auth/supervisor`.
5. Offline-first: ler de réplica local + outbox; nunca bloquear a venda esperando o CRM.
6. CPF/telefone gravados só com dígitos; dedup de cliente é do CRM.

---

## ADR-011 — Matriz de permissões e papéis (RBAC)

**Status:** Aceito e implementado.

**Contexto.** As ações sensíveis estavam atreladas a um flag `supervisor` (binário). Isso
não escala: um gerente precisa de relatórios e visão financeira, um administrador edita
cadastros, e o Mobile não pode inventar regras próprias.

**Decisão.** RBAC real com **catálogo de permissões + papéis**, fonte ÚNICA em
`@perseu/contracts` (`rbac.ts`), usado por CRM, PDV e futuros clientes.
- **Papéis** (poder crescente): `operador` → `supervisor` → `gerente` → `administrador` → `master`.
- **Permissões** (`pdv.*`, `crm.*`) são cumulativas por papel; `master` tem todas.
- **Permissão nunca só no frontend**: o front mostra/esconde, mas o **backend revalida**
  com `temPermissao(papel, permissao)` antes de executar (`pode(req, ...)` no PDV).
- **Self-authorization + override**: quem tem a permissão executa direto; quem não tem
  recebe `403 supervisor_requerido` e precisa de um **token de aprovação** de alguém que
  **tenha** aquela permissão (reusa o Supervisor PIN do ADR-005). Ex.: um Gerente cancela
  venda direto; um Operador precisa de aprovação.

**Consequências.**
- `OperadorCaixa.papel` (CRM) e `OperadorPdv.papel` (réplica) substituem a decisão por
  `supervisor` (mantido como derivado p/ compat). O JWT do operador carrega `papel`; o login
  devolve também `permissoes` (para a UI).
- `/auth/supervisor` exige que o aprovador **tenha a permissão** da ação (`ACAO_PERMISSAO`),
  não um flag genérico.
- Ações gateadas no PDV: `pdv.aplicar_desconto`, `pdv.cancelar_venda`, `pdv.reabrir_caixa`,
  `pdv.diferenca_caixa` (fechamento com diferença grande).

**Onde no código.** `packages/contracts/src/rbac.ts`, `apps/pdv-api/src/auth/*` (`pode`),
rotas de `vendas`/`caixa` (self-auth + override), `apps/api/src/modules/admin/operadores.routes.ts`
+ `apps/web/.../OperadoresTab.tsx` (seletor de papel).

---

## ADR-012 — Estratégia de apps: operacional (PDV) vs gestão (CRM)

**Status:** Aceito (decisão de estratégia; implementação do app é evolução).

**Contexto.** Quem opera a loja (caixa, garçom, balcão, delivery) **não** deve ver o CRM
administrativo (financeiro, relatórios, usuários, configurações). Misturar tudo num "CRM
Mobile para todos" aumenta a superfície de risco sobre dados estratégicos e infla a matriz
de permissões. A separação CRM/PDV (ADR-001) e o RBAC (ADR-011) já sustentam essa divisão.

**Decisão.** Não existe "CRM Mobile completo". Há **dois apps lógicos**:

1. **PDV Mobile (operacional)** — público: caixa, garçom, balcão, delivery, supervisor.
   Reusa **`pdv-api` + `@perseu/contracts` + RBAC**, offline-first (ADR-004).
   Funções: abrir venda, consultar produto/preço/estoque, receber pagamento, consultar e
   cadastrar cliente, cancelar venda (com autorização), reimprimir cupom, abrir/fechar
   caixa, sangria/suprimento. Impressão por Bluetooth/USB/rede (ADR-006: `esc_pos_*`).
2. **CRM Web (gestão)** — público: gerente, financeiro, compras, administrador, master.
   Produtos, estoque, financeiro, relatórios, usuários, empresas, permissões, auditoria —
   telas que fazem sentido em desktop/notebook. **Permanece web.**

**Exceção — aba "Gestão" (somente leitura) no Mobile.** Para o gerente fora da loja, um
módulo de **consulta** (dashboard, vendas do dia, faturamento, ticket médio, mais vendidos,
alertas, aprovações pendentes) — **nunca** o CRM completo de edição.

```
📱 PDV Mobile
├── Operação (PDV)        ← caixa, garçom, delivery, balcão
├── Gestão (somente leitura, gerente)  ← dashboard, vendas do dia, aprovações
└── Perfil
```

**Matriz de acesso por perfil (papel → sistema).** Imposta pelo RBAC + por identidades
separadas (PDV: `OperadorCaixa`; CRM: `Usuario`). Quem precisa dos dois (ex.: gerente)
existe nos dois cadastros.

| Perfil             | Sistema                          | Identidade |
| ------------------ | -------------------------------- | ---------- |
| Operador de caixa  | PDV                              | OperadorCaixa |
| Garçom / Balconista| PDV                              | OperadorCaixa (papel `operador`) |
| Delivery           | PDV                              | OperadorCaixa (papel `operador`) |
| Supervisor de loja | PDV (+ ações administrativas)    | OperadorCaixa (papel `supervisor`) |
| Gerente            | PDV + Gestão (leitura) + CRM     | OperadorCaixa (`gerente`) e/ou Usuario |
| Financeiro/Compras | CRM                              | Usuario |
| Administrador      | CRM                              | Usuario |
| Master             | CRM                              | Usuario |

**Consequências.**
- Garçom/balconista/delivery são **perfis operacionais** que hoje mapeiam ao papel
  `operador`; se precisarem de telas/permissões específicas, viram permissões novas no
  catálogo RBAC (fonte única), sem app à parte.
- O app nativo **não** acessa tabelas nem o backend do CRM — só `pdv-api` (ADR-001/002). A
  aba "Gestão" consome endpoints de leitura dedicados (a definir), respeitando o papel.
- A decisão Expo vs PWA, storage/sync offline no device e impressão nativa
  (Bluetooth/USB) entram numa ADR futura quando o app for implementado.

**Onde no código (futuro).** `apps/pdv-mobile` (reusa `pdv-api` + `@perseu/contracts`);
RBAC já pronto em `packages/contracts/src/rbac.ts`. _(épico rastreado na tarefa #43)._

---

### Adendo (2026-08-29) — três telas de gestão vêm para o mobile

**O que muda.** A decisão original mantinha *"usuários, empresas, permissões,
auditoria"* exclusivamente na web. Três telas passam a existir no app:
**Configurações**, **Backup** e **Administração do Grupo**.

**Por que a decisão mudou.** O critério do ADR-012 nunca foi "gestão não pode estar
no celular" — era *não expor o CRM administrativo a quem opera a loja*, e não inflar
a matriz de permissões. Esse critério continua valendo e é respeitado: as três telas
são gated por papel (Backup para admin/master, Administração só para master), e o
RBAC do backend é o mesmo. O que mudou foi a leitura de que **consultar** governança
exigisse notebook. "Quem ainda tem acesso ao sistema?" e "temos backup de ontem?" são
perguntas que se fazem longe da mesa — e Configurações nem é gestão do grupo: é a
conta de quem segura o aparelho.

**A linha que continua valendo: consultar e gerar, sim; editar governança, não.**
Ficaram DELIBERADAMENTE fora, e cada tela diz isso ao usuário em vez de esconder:

- **Restaurar backup** — cria uma empresa a partir do arquivo e não tem desfazer. Um
  toque errado com o polegar não pode ter esse alcance.
- **Editar permissões e convidar usuário** — a matriz é módulo×ação, uma grade; grade
  não cabe num polegar sem virar erro de toque, e conceder acesso por engano é falha
  de segurança que não avisa.
- **Ativar 2FA e preferências** — dependem de fluxo que só existe na web hoje.

O princípio permanece: **no celular, o que é reversível; na web, o que não é.**

---

## ADR-013 — DEV (dono da plataforma) ≠ MASTER (dono do grupo)

**Status:** Aceito e implementado (fundação; painel completo da plataforma é evolução).

**Contexto.** O papel `master` acumulava duas responsabilidades distintas: dono do
NEGÓCIO (gerencia seu grupo: empresas, usuários, operadores, relatórios) e dono da
PLATAFORMA (cria/exclui grupos, vê métricas globais). Pior: `escopoEmpresa` retornava
`undefined` (sem filtro) para QUALQUER master — ou seja, o master da PPCELL enxergava
dados de outro grupo e vice-versa (**vazamento cross-tenant**), latente porque o
master vinha sendo tratado como "um só".

**Decisão.** Camada acima do master:
- **Papel de sistema** — `Usuario.papelSistema: 'dev' | 'suporte' | 'auditoria' | null`
  (extensível; null = usuário de cliente). Hoje **só `dev` tem poderes**; `suporte` e
  `auditoria` são valores reservados para os épicos #64/#65. Usuários de plataforma
  existem **fora da estrutura de grupos** (o token ignora qualquer vínculo de empresa).
- **DEV (`papelSistema='dev'`)** — dono do SaaS. Único que: cria/lista grupos
  (`/admin/grupos`), roda backfill global (`/admin/sync/pdv`), enxerga TODOS os grupos.
  Não aparece para clientes. Criado **via env no boot** (`PLATFORM_OWNER_EMAIL` /
  `PLATFORM_OWNER_PASSWORD`, idempotente) — nunca hardcoded; em produção, trocar a
  senha no 1º login, ativar 2FA e remover a env.
- **MASTER (grupo)** — cliente dono do negócio. No login, `empresaIds` é **expandido
  para todas as empresas do(s) seu(s) grupo(s)** — e o escopo passa a filtrar por essa
  lista (nunca mais `undefined`). Vê e administra **só o próprio grupo**.
- `admin`/`staff` continuam restritos às empresas explicitamente atribuídas.
- Hierarquia: `DEV → Grupo → Empresa → Usuários` (+ operadores PDV por loja, ADR-011).

**Consequências.**
- **Correção de segurança**: master não enxerga mais outros grupos (testes de regressão
  em `tests/plataforma.test.ts` e `tests/provisioning.test.ts`).
- UI: "Painel Master" → **"Administração do Grupo"** (cliente). O DEV tem uma
  **interface SEPARADA** (`PlataformaShell`): ao logar com `papelSistema='dev'`, cai num
  painel enxuto estilo infraestrutura (header + KPIs globais + abas Grupos/Assinaturas/
  Auditoria/Health) — **sem** a sidebar nem os módulos operacionais do cliente
  (estoque/financeiro/CRM/RH). Cliente → interface operacional; DEV → interface de
  plataforma. Layouts, navegações e contextos distintos — impossível "vazar" navegação.
- Tabela **`Impersonacao`** criada desde já (quem assumiu, quem foi assumido, quando,
  ip, motivo) — o fluxo de impersonar chega no #65; sem a trilha, suporte vira inferno.
- Corrigido bug latente: `authorizeEmpresa` lia o `empresaId` do body em `onRequest`
  (body ainda não parseado) — movido para `preHandler`.
- Futuro (painel da plataforma): assinaturas/billing, módulos/feature flags, auditoria
  global, health monitor, impersonação — todos atrás de `requirePlataforma`.

**Onde no código.** `apps/api/prisma` (`Usuario.papelSistema`, `Impersonacao`),
`apps/api/src/modules/auth/auth.service.ts` (`buildTokenPayload` expande grupo),
`apps/api/src/middleware/auth.ts` (`ehDev`, `escopoEmpresa`, `requirePlataforma`),
`apps/api/src/server.ts` (`seedPlatformOwner` via env),
`apps/web/src/screens/Plataforma.tsx` (+ rota `/plataforma`, item na sidebar).

---

## ADR-014 — Billing por estrutura (planos, assinatura, cortesia)

**Status:** Aceito e implementado (fundação; gateway de pagamento é fase 2).

**Contexto.** O SaaS será oferecido gratuitamente no início, mas a estrutura de cobrança
precisa existir desde já — para ligar a monetização depois sem refazer arquitetura.
Cobrar por usuário é ruim (usuário custa quase nada); o que custa é a **estrutura da
operação** (empresas, tipos de estoque, dados). Logo: cobra-se por estrutura.

**Decisão.** Cadeia `Grupo → Plano → Limites → Status da assinatura → Pagamento (opcional)`.
- **Planos no BANCO** (tabela `Plano`, id = slug): Base (R$99: 2 empresas / 2 tipos de
  estoque / 5 usuários CRM / 10 operadores PDV), Pro (R$199: 5/5/∞/∞), Enterprise
  (R$399: tudo ∞), Custom (sob consulta, white-label). `null` = ilimitado. Cada plano
  tem `descricao`, `ativo`, flags (`apiLiberada`, `relatoriosAvancados`, `multiUnidade`,
  `suportePrioritario`, `whiteLabel`) e `modulos` (vazio = todos). O seed
  (`planos.ts`) é **create-if-missing** — o DEV ajusta preço/limites no banco sem o
  boot sobrescrever.
- **`Assinatura` por grupo** (`@unique grupoId`): `planoId` (FK), `status`, `trialAte`,
  `proximaCobranca`, `expiraEm`, `pagamentoManual`, `liberadoPor`, `observacoes`.
  Status: `trial | ativo | inadimplente | suspenso | cortesia` — todos existem já,
  mesmo sem cobrança ligada.
- **DEV pode dar CORTESIA** a qualquer grupo (plano cheio, sem cobrança, expirando
  quando quiser ou nunca). Crescer a base agora, cobrar depois.
- **Enforcement real**: `verificarLimite()` roda antes de criar empresa / tipo de
  estoque / convite (usuário CRM) / operador → **403** com código específico
  (`limite_empresas_atingido`, `limite_tipos_estoque_atingido`,
  `limite_usuarios_crm_atingido`, `limite_operadores_pdv_atingido`) e mensagem amigável.
  Grupo `suspenso`/`inadimplente` (ou trial/cortesia **expirados** — derivado por
  `statusEfetivo`) **bloqueia o login** dos usuários do grupo (`403 grupo_suspenso`).
  Usuários de plataforma (`papelSistema`) **nunca** são bloqueados por assinatura.
- **Gateway (fase 2): Asaas** — PIX/cartão/boleto, assinatura recorrente, API simples,
  popular em SaaS BR; Mercado Pago como alternativa. A Assinatura já tem os campos
  `provedorPagamento` / `customerId` / `subscriptionId` (opcionais) — plugar o gateway
  não muda o schema. Hoje `pagamentoManual=true` e a liberação é manual pelo DEV.

**Consequências.**
- O módulo **🌎 Plataforma** virou um painel completo no MESMO design system do CRM
  (sidebar/cards/tabelas/modais idênticos — extensão natural, não um app paralelo),
  com submenus: **Dashboard** (grupos por status + 🟢 serviços CRM/PDV/Redis/BullMQ/
  Postgres — e nada mais), **Grupos** (tabela com plano/status/uso vs limites + ações
  [Entrar (#65)] [Editar] [Assinatura] [Suspender]), **Projetos** (visão arquitetural:
  cards CRM/PDV/Mobile com status/versão/deploy), **Assinaturas** (gerenciar plano/
  status/cortesia/datas/observações + **histórico de alterações** via auditoria +
  receita estimada e distribuição por plano), **Health** (serviços + DLQ) e
  **Auditoria** (trilha global). Visível APENAS p/ `papelSistema='dev'` — backend
  valida tudo com `requirePlataforma` (nunca só o front).
- Grupos novos nascem em **trial Pro 30 dias** (`provisioning.service`); trial vencido
  vira `suspenso` (derivado) até regularização. Os grupos existentes foram para
  **cortesia Enterprise (nunca expira)** — o dono não é cobrado.
- A fundação fica pronta: plugar o Asaas depois é preencher os campos de gateway,
  `pagamentoManual=false` e mapear webhooks para `status` (ativo/inadimplente).

**Onde no código.** `apps/api/src/modules/plataforma/{planos,assinatura.service}.ts`,
`apps/api/prisma` (`Plano`, `Assinatura`), enforcement em `admin/config.routes.ts`,
`admin/convites.routes.ts`, `admin/operadores.routes.ts`, bloqueio de login em
`auth/auth.routes.ts`, endpoints `/admin/plataforma/{dashboard,planos,assinaturas,
auditoria,projetos,dlq}` + `PUT /admin/grupos/:id` em
`admin/admin.routes.ts`, UI `apps/web/src/screens/plataforma/` (Shell, Dashboard,
Grupos, Projetos, Assinaturas, Health, Auditoria). Testes: `apps/api/tests/billing.test.ts`.

---

## ADR-015 — Landing page como projeto independente (camada comercial)

**Status:** Aceito e implementado.

**Contexto.** O produto existe (CRM, PDV, Plataforma, Billing), mas não há porta de
entrada comercial. A landing NÃO é tela do CRM nem do módulo DEV — é a vitrine
pública, com requisitos opostos aos dos apps (SEO, Lighthouse 95+, zero login).

**Decisão.**
- **Projeto separado `apps/landing`** no monorepo. **Vite + HTML/CSS/TS sem
  framework**: HTML pré-renderizado (SEO real), sem React — página inteira em
  ~12 kB gzip; Lighthouse 95+ por construção, não por otimização posterior.
- **Conteúdo estático + melhoria progressiva**: a seção Planos já vem completa no
  HTML (funciona sem JS e sem API); o `main.ts` atualiza os valores com os planos
  REAIS via `GET /public/planos`. Única outra interação: o formulário de
  demonstração (`POST /public/leads`).
- **Superfície pública mínima na API** (`modules/public/public.routes.ts`):
  `GET /public/planos` (só ativos) e `POST /public/leads` — ambos com rate limit
  apertado (10/min) e o form com **honeypot** (bot recebe 201 falso e nada é salvo).
  Em produção, `LANDING_URL` libera o CORS para o domínio da landing.
- **Lead vira registro de verdade**: tabela `LeadPlataforma` (nome, empresa,
  telefone, email, origem) — lead NOSSO (venda do SaaS), separado do `Lead` do CRM
  dos clientes. Visível em **🌎 Plataforma → Leads** (DEV).
- **Design**: dark premium estilo Stripe/Vercel/Linear — sem carrossel, sem
  animação excessiva; mockup do produto em SVG inline (sem imagem externa).
  Responsivo (desktop/tablet/mobile com menu hambúrguer).
- **SEO**: meta tags, Open Graph + `og.png` (1200×630), canonical, JSON-LD
  (SoftwareApplication + FAQPage), `sitemap.xml`, `robots.txt`.
- **Preparada para crescer**: MPA — `roadmap.html`, `privacidade.html`,
  `termos.html` já existem; blog/ajuda/docs/portal entram como novos inputs no
  `vite.config.ts`, sem retrabalho.

**Consequências.**
- Funil completo: visitante → formulário → `LeadPlataforma` → tela Leads do DEV.
- O domínio `perseu.app` é **placeholder** — trocar em canonical/OG/sitemap/robots
  no lançamento (checklist no `apps/landing/README.md`).
- Páginas legais são **modelo** (marcadas no próprio texto) — revisar com jurídico.

**Onde no código.** `apps/landing/` (projeto completo),
`apps/api/src/modules/public/public.routes.ts`, `apps/api/prisma`
(`LeadPlataforma`), `GET /admin/plataforma/leads` em `admin/admin.routes.ts`,
`apps/web/src/screens/plataforma/Leads.tsx`. Testes: `apps/api/tests/public.test.ts`.

---

## ADR-016 — Compras como motor (origem de verdade)

**Status:** Aceito e implementado (Fase 1: XML de NF-e + cascata; IA/WhatsApp na Fase 2).

**Contexto.** Em quase todo ERP o funcionário lança a mesma compra 5 vezes (pedido,
estoque, conta a pagar, financeiro, custo). Decisão: o documento do fornecedor entra
**uma vez** e o sistema propaga o resto. O módulo Compras vira a **origem de verdade** —
estoque, custo, financeiro, fornecedor e indicadores nascem dele.

**Decisão.** Fluxo `Documento → Extração → Vínculo (com aprendizado) → Aprovação → Cascata`.
- **`DocumentoCompra`** (pedido recebido): origem (xml/manual/imagem/whatsapp), status
  `recebido → conferencia → lancado` (+ erro/descartado), dados extraídos, `parcelas`
  (duplicatas), `confiancaMedia`, e os vínculos da cascata (`pedidoId @unique`,
  `fornecedorId`) que garantem **idempotência**. `ItemDocumentoCompra` = linha extraída
  + matching. `VinculoProdutoFornecedor` = aprendizado (descrição normalizada → produto).
- **Extração determinística (sem IA): parser de NF-e XML** (`packages/shared/nfe-xml.ts`) —
  é o que o fornecedor brasileiro mais envia; extrai emitente, número, valor, itens e
  **parcelas/vencimentos**. PDF/imagem/foto/WhatsApp ficam atrás do **mesmo seam**
  (`extrator.ts` → `extrairPorIa` devolve 501 até a IA/OCR entrar — mesma filosofia do
  gateway de pagamento: estrutura agora, integração depois).
- **Matching GENÉRICO orientado a IDENTIFICADORES** (`matching.service.ts`) — o motor NÃO
  conhece "carne", "roupa" ou "celular"; serve a qualquer segmento. Ordem de precisão:
  (1) aprendizado por código do fornecedor (cProd) e (2) por descrição = 100%;
  (3) **GTIN/EAN** (código de barras do fabricante) = 99%; (4) **SKU** interno == código
  do fornecedor = 96%; (5) nome igual normalizado = 95%; (6) similaridade por tokens
  ("Picanha" ⊂ "PICANHA BOV RESF"). ≥ 85% vincula sozinho; o resto pede confirmação.
  **Toda confirmação manual vira aprendizado** (descrição + código) — a próxima nota
  reconhece sozinha. Produto é **universal**: `gtin`, `sku`, `unidadeMedida` (un/kg/l/m/
  cx…), `ncm`, `marca` — a entrada da nota ainda enriquece GTIN/unidade que faltarem.
  Custo médio é matemática pura, **independente da unidade**.
- **Custo médio ponderado** (`custo.service.ts`, função pura): a entrada recalcula o
  custo pela média ponderada pela quantidade — antes o sistema nem recalculava custo.
- **Cascata transacional e idempotente** (`aprovarDocumento`): resolve/cria fornecedor →
  cria Pedido de Compra (Entregue) → por item: ItemPedido + entrada de estoque + custo
  médio + `MovimentacaoEstoque` (motivo `entrada_nf`) + aprendizado → cria Despesa(s)
  como **conta(s) a pagar** (uma por duplicata, ou única pelo total) → marca o documento
  como `lancado` ligado ao pedido → auditoria + publicação do produto pro PDV
  (best-effort). Exige todos os itens `vinculado` ou `ignorado`; relançar falha
  (`ja_lancado`). **Histórico do fornecedor** (total, última, média mensal, produtos)
  é derivado dos documentos lançados.

**Consequências.**
- Diferencial real para alimentação (churrascaria/restaurante/hamburgueria): zero
  redigitação a partir do XML; custo e margem ficam corretos sozinhos.
- UI **Compras** (Estoque → Compras): receber XML → conferência/vínculo por item →
  aprovar → vê pedido, contas a pagar e custos atualizados. Mesmo design system do CRM.
- **Produto novo sem sair da tela**: quando o item não casa, a própria linha tem
  **"+ Criar produto"** (`POST /compras/itens/:id/criar-produto` →
  `criarProdutoEVincular`). Abre um modal **pré-preenchido pela NF-e** (nome, custo,
  unidade, GTIN, código do fornecedor → SKU) + **"Onde armazenar?"** (tipos de estoque
  do grupo). Salvou → produto criado (saldo 0; a entrada vem na aprovação) e **vinculado
  na hora**, com aprendizado (a próxima nota reconhece sozinha). Por item: **vincular /
  criar / ignorar** (ignorado = não controla estoque, entra só no financeiro pelo total).
- **Fase 2 (atrás do seam, sem refazer arquitetura):** OCR por IA de PDF/foto, recepção
  por WhatsApp (`Compras@empresa`), e sugestão automática de compra (consumo médio ×
  cobertura de estoque × melhor preço no histórico).

**Onde no código.** `packages/shared/src/business/{nfe-xml,produto-match}.ts`,
`apps/api/src/modules/compras/{extrator,custo.service,matching.service,compras.service,compras.routes}.ts`,
`apps/api/prisma` (`DocumentoCompra`, `ItemDocumentoCompra`, `VinculoProdutoFornecedor`),
`apps/web/src/screens/Compras.tsx`. Testes: `packages/shared/.../nfe-xml.test.ts` +
`produto-match.test.ts`, `apps/api/tests/compras.test.ts`.

**Maturação do fluxo XML (pós-validação em NF-e reais).** Depois de auditar DANFEs/XMLs
reais, fechamos os bloqueadores operacionais com teste de regressão para cada um:

| Bloqueador | Status | Commit |
| --- | --- | --- |
| P0 — NF-e duplicada (chave) → bloqueio hard 409 | ✅ | `4e3bd49` |
| P1 — desconto (vDesc) refletido no custo médio (líquido) | ✅ | `d7bd019` |
| P2 — unidade incompatível (sinônimos + canônico) → trava aprovação 422 | ✅ | `cda72c6` |
| Reconciliação Σ duplicatas (vDup) × vNF no preview | ✅ | `2110bc0` |

Σ parcelas = vNF passou a ser **regra permanente do sistema** (`conferirParcelas`,
aviso no preview), não checagem manual. As demais hipóteses de parcelamento dependem
de **evidência real** e seguem abertas — ver backlog P0.1.

**Backlog aberto:**

```text
Encerramento do módulo XML
  [ ] Conseguir 1 NF-e parcelada real (2 parcelas)
  [ ] Conseguir 1 NF-e parcelada real (3 parcelas — 30/60/90)
  [ ] Anonimizar e congelar como fixture permanente
  [ ] Rodar regressão completa do parser
  Validar no emissor real:  ✓ dVenc  ✓ nDup  ✓ vDup  ✓ Σdup == vNF  ✓ estrutura <cobr>
  Variações de emissor a confirmar: TOTVS, Winthor, Sankhya, SAP, Omie, Bling.
  Hoje: fixtures sintéticos + reconciliação automática (Σdup×vNF) — falta a leitura
  de uma nota parcelada REAL. Estado: "protegida por validação automática + aguardando evidência real".

Política de frete (decisão de negócio — ver abaixo; bloqueia código)
  [ ] Frete entra no CMV (custo) ou despesa operacional separada?
  [ ] Rateio por valor (vProd) ou por peso/quantidade?
  [ ] Fornecedores enviam CIF (frete embutido) ou FOB (destacado)?
  [ ] Implementar rateio somente após a resposta.

Depois disso
  [x] Revisão final da cascata Compras → Estoque → Financeiro
      → E2E sintético cobre happy path + idempotência + rastreabilidade
        (apps/api/tests/compras-e2e.test.ts). Commit 96f6349.
  [ ] Teste ponta a ponta com nota REAL (depende do XML parcelado real)
  [ ] Homologação operacional
```

**Decisão de negócio ABERTA (bloqueia código de rateio).** Frete (`vFrete`) e outras
despesas acessórias (`vOutro`) hoje são lidos do XML mas **não rateados** (corretos
porque nos XMLs reais analisados vinham 0). Antes de qualquer rateio, o cliente precisa
decidir a política de custo: **frete compõe o CMV (custo do produto, rateado entre os
itens)** ou **entra como despesa operacional separada**. A escolha muda custo médio,
margem, DRE e CMV — é história própria, não correção técnica. Não codificar até a resposta.

---

### Adendo (2026-08-28) — como o documento ENTRA no motor

O motor sempre teve uma entrada (XML) e um seam para as outras. A ordem das
entradas, da mais confiável para a menos, é decisão consolidada:

1. **XML da NF-e** — determinístico, sem custo, com validade jurídica. Preferido
   sempre que existir (`extrairDeXml`).
2. **Chave de acesso** (44 dígitos: digitada, colada ou lida do QR da DANFE) —
   `POST /compras/documentos/chave-preview`. A chave sozinha já identifica
   emitente, UF, modelo, série e número (`parseChaveNFe`), o que basta para
   **avisar duplicata antes de qualquer conferência**. Com a busca ligada, ela
   vira o XML oficial e cai no caminho 1.
3. **PDF com camada de texto** — a DANFE impressa traz a chave como texto
   selecionável: extrair o texto e achar a chave leva ao caminho 2 **sem OCR**.
   Este é o ponto que costuma ser subestimado: a maior parte dos PDFs não
   precisa de IA. Implementado em `compras/pdf-chave.ts` **sem dependência
   nova** — o texto do PDF vive em content streams comprimidos com Flate, e
   `node:zlib` descomprime de fábrica; o objetivo é achar 44 dígitos, não
   renderizar o documento. Trata literais `(texto)` e hexadecimais `<hex>`, que
   são as duas formas em que o PDF grava texto. Limite assumido: fonte com
   codificação própria (CID sem ToUnicode) e PDF que é só imagem não têm texto
   legível — nesses casos a resposta é "não achei", e o usuário digita a chave.
   Nunca fica pior que antes da rota existir. Se a taxa de acerto em notas reais
   decepcionar, aquele arquivo é o ponto de troca por uma biblioteca completa:
   nada mais no motor depende de como o texto foi obtido.
4. **Leitura por IA** (`ia-extrator.ts`) — último recurso: foto, scan sem texto e
   NFS-e municipal, que não tem chave nacional nem trafega no DFe da SEFAZ.
   Implementado com Claude (`claude-opus-5`) via SDK oficial, usando
   **structured outputs**: o modelo é obrigado pelo schema a devolver a forma
   esperada, com números como números — não é "peça JSON e torça". O prompt manda
   devolver `null` no que não estiver legível, porque campo vazio é melhor que
   número inventado quando o destino é estoque e conta a pagar.

   Duas defesas, e as duas são o ponto:
   - **Confiança por campo** (0-100) vem na mesma resposta; abaixo de 80 o campo
     vira AVISO no preview, com o percentual e o que fazer. O usuário vê o que
     está fraco *antes* de aprovar.
   - **Conferência obrigatória**: a saída é a mesma `ExtracaoDocumento` do XML, e
     por isso cai na mesma tela, com o mesmo matching e a mesma aprovação. Não há
     caminho curto para o dado entrar sem passar por olho humano.

   Sem `ANTHROPIC_API_KEY` a rota recusa dizendo o porquê e aponta os caminhos
   determinísticos — nunca finge que leu. `GET /compras/capacidades` expõe isso,
   e a UI só oferece o envio de foto quando está ligado.

   Custo é decisão de operação, não de código: cada documento lido é uma chamada
   paga, e é por isso que a IA fica DEPOIS de XML, chave e PDF-por-texto na
   ordem — quando um deles resolve, a IA nem é alcançada.

**Por que a ordem importa, e não é preferência de custo.** A cascata alimenta
estoque, custo médio e conta a pagar. Um erro de leitura não produz "texto
errado": produz dado financeiro errado num ledger que o ADR-007 proíbe
sobrescrever. Então o sistema prefere o documento oficial ao documento
interpretado, sempre que puder escolher.

**Descartado: consultar o XML sem certificado (sites tipo "gerar DANFE pela chave").**
Investigado em 2026-08-28. Não é opção, e não por limitação nossa: desde 07/07/2020
(Ajuste SINIEF 16/2018) a consulta pública por chave devolve **apenas o resumo** —
emitente, destinatário, valor total e situação. **Não traz itens, NCM, CFOP nem
impostos.** Os itens são justamente o que o motor precisa: sem eles não há matching,
entrada de estoque nem custo médio. O `nfeProc` completo exige certificado de quem é
**participante** da nota (emitente, destinatário ou transportador).

Por isso os serviços do mercado se dividem em dois, e nenhum contorna a regra: os
gratuitos desenham a DANFE a partir do resumo (bom para conferir com o olho, inútil
para importar), e os pagos (FiscalAPI, Espião NF-e, Qive) entregam o XML completo
**com certificado** — o seu, ou procuração eletrônica no e-CAC. Ou seja: terceirizam
a custódia, que é exatamente a decisão em aberto, não a eliminam.

Usar esses sites como backend também está descartado por outro motivo: sem contrato
nem SLA, quebra quando mudam o HTML, e mandaria dado fiscal dos **clientes** para um
terceiro sem acordo — responsabilidade nossa num sistema multi-tenant (ADR-009/013).

**Backlog: checar a SITUAÇÃO da nota antes de importar.** A consulta pública informa
se a nota está autorizada, cancelada ou denegada — e importar nota cancelada é erro
caro, porque gera estoque e conta a pagar de algo que não existe. Fica no backlog e
**não** como caminho separado: a consulta pública tem captcha, de propósito, para
impedir automação. Entra junto com o caminho do certificado (fase 2), que já resolve
o XML e dá acesso à situação pela via oficial.

**Busca do XML por chave (fase 2).** Isolada em `compras/sefaz.service.ts`, no
padrão do `notify.service`: funciona sem credencial, dizendo com clareza que não
está configurada — nunca finge que buscou. `GET /compras/capacidades` expõe o que
está ligado para a UI não oferecer caminho que vai falhar. O caminho escolhido
(SEFAZ direta com certificado A1) tem três consequências registradas no cabeçalho
daquele arquivo: exige **manifestação** para receber o XML completo com itens (sem
ela vem só o resumo, que não serve para matching), o certificado é **por CNPJ** —
e portanto por tenant, o que é decisão de guarda de credencial de terceiro ainda
em aberto —, e **não cobre NFS-e**, que é municipal.

---

## ADR-017 — Período financeiro global e unificado

**Status:** Aceito e implementado.

**Contexto.** Cada tela financeira tinha sua PRÓPRIA implementação de período: o
Dashboard com Hoje/Semana/Mês/Ano (default Hoje), Despesas/Receitas com o KPI fixo em
'ano', Relatórios com Mês/Trimestre/Semestre/Ano + custom — e o backend tinha **3
cópias divergentes** do cálculo de intervalo. Resultado: inconsistência e UX amadora.

**Decisão.** Uma fonte única de período, ponta a ponta.
- **Backend:** `apps/api/src/lib/periodo.ts` — `getPeriodoBounds(modo, inicio?, fim?)`
  devolve `{inicio, fim, inicioAnterior, fimAnterior}` para
  `hoje|semana|mes|trimestre|semestre|ano|personalizado`. **fim = último dia do
  período** (não "até hoje"), conforme a spec. As 4 rotas (dashboard, despesas,
  receitas, relatórios) importam esse helper; as 3 cópias locais foram removidas.
  Endpoints aceitam `periodo` + `inicio`/`fim` (ISO). Listas de despesas/receitas
  ganharam filtro de data — a TABELA também respeita o período, não só os cards.
- **Frontend:** `PeriodoProvider`/`usePeriodo` (`apps/web/src/periodo/PeriodoContext.tsx`)
  guarda `{modo, inicio, fim}`, **default Mês**, persiste em localStorage e ENTRE telas.
  `<PeriodFilter/>` (`apps/web/src/ui/PeriodFilter.tsx`) é o único controle (Hoje/Mês/
  Semestre/Ano + Período personalizado). Dashboard, Despesas, Receitas e Relatórios
  consomem o MESMO estado — trocar uma vez vale em tudo.
- **Comparação** "vs período anterior" já vem do helper (`inicioAnterior/fimAnterior`)
  e alimenta os cards do Dashboard.

**Consequências.** Datas em horário LOCAL (evita o deslize de fuso já documentado);
data-only 'yyyy-mm-dd' é interpretada como local no backend. A seleção persiste ao
navegar Despesas → Receitas → Relatórios. Comparação por período no Despesas/Receitas
KPIs fica fácil de plugar (o helper já entrega o anterior).

**Onde no código.** `apps/api/src/lib/periodo.ts` (+ uso em dashboard/despesas/receitas/
relatorios routes), `packages/shared/.../validators/despesa.ts` (inicio/fim),
`apps/web/src/periodo/PeriodoContext.tsx`, `apps/web/src/ui/PeriodFilter.tsx`, telas
Dashboard/Despesas/Receitas/Relatorios. Testes: `apps/api/tests/periodo.test.ts`.

---

## ADR-018 — Off-boarding e revogação imediata de acesso (RBAC-02)

**Status:** Aceito e implementado. Estende o [ADR-011](#adr-011--matriz-de-permissões-e-papéis-rbac).

**Contexto.** O access token é **stateless** (JWT, TTL 8h) e carrega `empresaIds`/
`permissoes` assados no login. Logo, remover o vínculo `UsuarioEmpresa` no banco **não**
derrubava o token vigente — "remover usuário" ≠ "remover acesso" por até 8h.

**Decisão (off-boarding).** `DELETE /admin/usuarios/:id/empresas/:empresaId` remove o
**vínculo** (não o usuário — preserva conta e autoria histórica; ADR-007). Guardas:
não remover o **último master** da empresa (`ULTIMO_MASTER`, inclui auto-remoção); só
master remove master; cancela convites pendentes do e-mail+empresa; auditoria
obrigatória com motivo opcional; `deleteMany` torna a operação idempotente sob
concorrência.

**Decisão (revogação imediata, POR EMPRESA).** Marca-se no Redis, por **(usuário,
empresa)**, o instante da revogação (`auth:revogado:<user>:<empresa>`, TTL 8h). O
`authenticate` faz um `mget` das empresas do token e **live-filtra** de
`request.user.empresaIds`/`permissoes` aquelas revogadas após o `iat` — a enforcement a
jusante (escopoEmpresa/requireModulo) passa a negar só aquela empresa. **Granularidade
por empresa** (não por usuário): sair da empresa A não derruba o acesso a B nem força
re-login. O `/auth/refresh` já reconstrói os claims do banco, então um refresh também
não re-concede a empresa removida.

**Custo operacional (consciente).** A revogação imediata adiciona **1 `mget` Redis por
request autenticado**. Hoje é irrelevante, mas cresce com polling/abas/usuários — passa
a existir em TODA rota autenticada. **Fail-open**: se o Redis cair, não filtra nem
tranca (a janela máxima volta ao TTL do token). Caminho de evolução, se o custo pesar:
cache em memória com TTL curto (revalida no Redis a cada N s) — troca GETs por uma
janela de até N s na propagação da revogação. Não feito por antecipação.

**Hardening (revisão de prontidão para produção).** Dois pontos do mecanismo que roda
em ~100% das rotas autenticadas: (1) **TTL da marca** = derivado de `JWT_EXPIRES_IN`
(não mais `8h` hardcoded) — a marca tem de sobreviver a qualquer token ainda válido;
se for menor, expira antes do token e abre janela de re-acesso. (2) **Redis Cluster:**
as chaves usam hash-tag `auth:revogado:{<user>}:<empresa>` para o `MGET` cair sempre no
mesmo slot (cross-slot falha em cluster, e o fail-open mascararia a falha — revogação
silenciosamente inerte). Pontos ainda conscientes e NÃO alterados: **fail-open** (Redis
fora → não filtra, janela volta ao TTL) e **edição de permissões** (matriz) continua
valendo no próximo login/refresh — só a REMOÇÃO de empresa é imediata.

**Gap rastreado (observabilidade do fail-open — para a frente "Readiness de Produção").**
O fail-open é silencioso: numa degradação de Redis a revogação para de agir e ninguém
percebe. Instrumentar o caminho crítico (`empresasRevogadas`): (1) contador de falhas de
lookup; (2) latência média do `mget`; (3) contagem de requests que caíram no fail-open.
Coleta + exposição (pino estruturado / `/metrics`) + alerta — fazer dentro da estratégia
de observabilidade, não como contador ad-hoc, para não construir duas vezes.

**Onde no código.** `apps/api/src/lib/revogacao.ts`, `apps/api/src/plugins/jwt.ts`
(authenticate), `apps/api/src/modules/admin/admin.routes.ts` (DELETE vínculo),
`apps/web/src/screens/Configuracoes.tsx` (botão "Remover acesso"). Testes:
`apps/api/tests/rbac-offboarding.test.ts` (7 casos, incl. acesso cirúrgico multiempresa
e concorrência).

**Estado da frente RBAC.** Ciclo de vida do usuário fechado e testado: convidar →
aceitar → trabalhar → alterar permissões → remover acesso → cancelar convite pendente.
Coberto por: RBAC-01 (aceite de convite, `convites.test.ts`), RBAC-02 (off-boarding +
revogação, este ADR), RBAC-03 (cancelamento de convite, `convites.test.ts`), matriz e
enforcement (`rbac.test.ts`, `auditoria-permissoes.test.ts`).

**Deliberadamente FORA (governança, não engenharia) — só após decisão de negócio:**
troca de papel (staff⇄admin⇄master) e delegação. Perguntas abertas que precisam de
resposta ANTES de codar: admin pode promover admin? só master concede master? pode
rebaixar o criador da empresa? downgrade preserva ou zera permissões customizadas? o
plano limita nº de admins? o que acontece com convites pendentes do promovido/rebaixado?

**Homologação do ciclo RBAC (checklist operacional — executar com usuários reais):**

```text
Convites
  [ ] criar convite → abrir link do e-mail → aceitar → login → conferir permissões
Multiempresa
  [ ] usuário em A e B → remover de A → segue operando em B → A some do seletor
Off-boarding
  [ ] remover usuário → acesso cai na hora → auditoria registrada → convites pendentes cancelados
Cancelamento de convite
  [ ] criar convite → cancelar → abrir link antigo → mensagem de erro correta (convite inválido)
```

---

## ADR-019 — Escopo de tenant vem do token: master é dono do grupo, não da plataforma

**Status:** Aceito e implementado (2026-08-27). Endurece o
[ADR-009](#adr-009--isolamento-multiempresa) e o [ADR-013](#adr-013--dev--master).

**Contexto.** Reportado como "na tela de Administração do Grupo aparecem usuários de
outras lojas". Reproduzido com os três tenants de demonstração e era mais grave: não
eram outras lojas do grupo, eram **outros grupos**. Autenticado como master do TechCell:

| Rota | Vazava |
| --- | --- |
| `GET /admin/usuarios` | 11 usuários dos 3 grupos — e-mail, último login, 2FA, papéis e permissões alheios |
| `GET /admin/estrutura` | os 3 grupos, com empresas e unidades |
| `GET /empresas` | as 3 empresas da plataforma |
| `GET /empresas/:id/unidades` | lojas de outro tenant |
| `GET /despesas` | 18 despesas, 6 de cada tenant |
| `GET /despesas?empresaId=<alheio>` | contas a pagar nominais do concorrente |
| `GET /despesas/kpis?empresaId=<alheio>` | totais financeiros, idênticos ao `sum()` no banco |

**Causa.** Duas convenções conviviam. O helper `escopoEmpresa()` sempre disse que só o
DEV enxerga todos os grupos, e o `buildTokenPayload` já expande o `empresaIds` do master
para todas as empresas **do próprio grupo**. Mas essas rotas escapavam o escopo à mão —
`const empresaIdsFiltro = user.papel === 'master' ? undefined : user.empresaIds` — e
`undefined` no Prisma significa *sem filtro*, isto é, a plataforma inteira. Tratavam
master como superusuário global, que é o papel do DEV (ADR-013). Contribuiu para o
engano o **docblock do próprio `escopoEmpresa`**, que descrevia "master + sem empresaId
→ todas as empresas" — comportamento que a implementação nunca teve.

**Decisão.**

1. **O escopo vem sempre do token.** Toda leitura/escrita sensível filtra por
   `empresaId: escopoEmpresa(user, empresaId)`. É proibido montar o filtro à mão, e
   proibido que qualquer papel de cliente resulte em `where` sem `empresaId`.
2. **Guard único de rota:** `podeAcessarEmpresa(user, empresaId)` (`ehDev ||
   empresaIds.includes`). Fica banido o padrão
   `user.papel !== 'master' && !user.empresaIds.includes(id)`, que deixava o master
   passar com o `empresaId` de qualquer tenant.
3. **Só `ehDev` escapa do escopo.** Master é dono do **grupo**; DEV é dono da
   plataforma. Nenhuma rota nova pode usar `papel === 'master'` como sinônimo de
   "vê tudo".
4. **Rota de listagem nova exige teste cross-tenant** em `multiempresa.test.ts`
   (tenant vizinho + asserção de que não aparece). Sem isso a suíte não protege: ela
   passou verde durante todo o período do vazamento porque só cobria admin × empresa
   **dentro do mesmo grupo**.

**Sub-caso: rota por `:id` (varredura de 2026-08-27).** Escopar a listagem não basta.
Uma rota que recebe o id do recurso e o carrega direto (`findUnique({ where: { id } })`)
atravessa tenant mesmo com a listagem correta — bastava um token válido de qualquer
grupo mais o id. A regra: **carregue o recurso, confira a empresa DELE, só então
opere** (`if (!podeAcessarEmpresa(user, recurso.empresaId)) → 403`), que é o idiom que
o `PUT /estoque/itens/:id` já usava. Para recursos sem `empresaId` o escopo é o do
dono: `OperadorCaixa` pertence ao **grupo** (`op.grupoId !== user.grupoId`). Rotas por
QR/código respondem **404**, não 403, para não confirmar a existência do código.

A varredura achou 19 rotas assim. As destrutivas eram cross-tenant de verdade:
`DELETE` de item de estoque (que ainda publicava `produto.removido` no PDV do dono),
de cliente, fornecedor, receita, pedido, funcionário e operador de caixa; `POST` de
movimentação e transferência de estoque; e um `deleteMany` de descongelamento filtrado
por um `empresaId` vindo do **body**, sem checagem nenhuma. As de leitura entregavam
ledger de estoque (com nome e e-mail de quem criou/aprovou no outro grupo), histórico
de pedido e de lead. Ficou registrado o que **já estava certo** e serve de referência:
`admin/config.routes.ts` (25 rotas, todas com `empresa.grupoId !== grupoId → 404`),
`compras` (`findFirst({ where: { id, empresaId } })`), `backup`, `conciliação` e
`centro-custo`.

**Consequências.** As 8 rotas acima foram reescritas sobre `escopoEmpresa`/`ehDev`, e
**62 guards permissivos em 12 módulos** foram trocados pelo helper. Esses 62 não
vazavam — a query embaixo já usava `escopoEmpresa` —, mas eram a armadilha que se
materializou em `despesas.routes.ts`, o único módulo do financeiro que nunca adotou o
helper: lá o guard permissivo encontrou uma query sem escopo e virou vazamento
financeiro entre concorrentes. Custo de runtime: nenhum (mesma query, mesmo índice).
O papel de plataforma segue intacto: o DEV continua listando os 11 usuários e as 3
empresas. O docblock enganoso do `escopoEmpresa` foi corrigido.

**Onde no código.** `apps/api/src/middleware/auth.ts` (`podeAcessarEmpresa`,
`escopoEmpresa`), `modules/admin/admin.routes.ts` (`/usuarios`, `/estrutura`),
`modules/empresas/empresas.routes.ts`, `modules/financeiro/despesas.routes.ts`
(listagem, `/kpis`, `/centros-custo`) e os 12 módulos com guards trocados.
Testes: `apps/api/tests/multiempresa.test.ts` — bloco "Isolamento entre grupos
(master não enxerga outro tenant)", 7 casos, **verificados falhando contra o código
anterior** (`git stash` do `src`) e passando com o fix.

**Roteiro de reprodução (para regressão futura).** Com `db:seed:demo`, autentique como
`master@techcell.test` e chame `/admin/usuarios`, `/empresas`, `/admin/estrutura` e
`/despesas`: só pode aparecer o próprio tenant. Repita passando o `empresaId` de outro
tenant em `/despesas`, `/despesas/kpis` e `/empresas/:id/unidades`: os três devem
responder **403**.


### Adendo ao ADR-019 (2026-09-01) — a mesma falha existia no PDV

A auditoria do ADR-019 cobriu o CRM. O PDV não foi auditado na época, e tinha a
mesma classe de problema. Duas brechas, **verificadas por exploração** antes da
correção:

1. **`GET /lojas` sem autenticação nenhuma**, devolvendo as empresas de TODOS os
   tenants — nome, grupo e contagem de produtos. Bastava alcançar a API.
2. **`POST /caixa/:id/movimento` sem checagem de empresa.** Um operador da loja A
   registrou sangria de R$ 500 no caixa aberto da loja B. Escrita FINANCEIRA
   cruzando tenant, afetando o fechamento de quem nem soube. Todas as outras
   rotas de caixa já verificavam; só essa passou.

Corrigidas, com 5 casos em `apps/pdv-api/tests/multitenant.test.ts` conferidos
**falhando** contra o código anterior (3 dos 5 caem sem as correções).

Lição que vale registrar: o ADR-019 foi tratado como "problema do CRM". Era
problema de PADRÃO — e o padrão estava nos dois produtos.

---

## ADR-020 — Offline real: o desktop hospeda a própria API e o próprio banco

**Status:** Aceito. Implementação em fases (Fase 1 do PDV em andamento).

**Contexto.** A ADR-004 garante que o PDV não depende do **CRM** estar no ar, e isso é
verdade: existe réplica local no banco do PDV, `EventoOutbox` e worker de drenagem. Mas ela
cobre um eixo só. O outro eixo estava aberto e não estava escrito em lugar nenhum:

> o **cliente** (navegador ou shell Electron) depende da **própria API** estar acessível.

Verificado no código, não suposto:
- `apps/pdv-web/src/api.ts` — todo dado vem de `fetch`; o catálogo é buscado a cada
  consulta e **não há cache local**. Só token, sessão, loja e autolock ficam em
  `localStorage`. O carrinho é `useState`: some ao recarregar.
- O `OfflineBadge` citado na ADR-004 consulta `/sync/status` **na API**. Ele fica vermelho
  exatamente quando já não é possível vender — mede a fila PDV→CRM, não a sobrevivência do
  caixa.
- `apps/web` → `apps/api` tem a mesma forma.

Consequência prática: se a API estiver numa VPS, internet caiu = caixa parado e lançamento
parado. Se estiver numa máquina da loja, a internet é irrelevante e o risco vira a máquina.
O `DEPLOY.md` não se comprometia com nenhuma das duas topologias — e a decisão de produto é
que **as duas precisam funcionar**, porque não dá para exigir servidor local de todo cliente.

**Decisão.** Os aplicativos desktop deixam de ser cascas sobre um servidor remoto e passam a
**hospedar a API e o banco localmente**, sincronizando com o servidor central quando houver
rede. O front não muda de arquitetura: continua falando HTTP, só que com `127.0.0.1`.

Escolhido por reaproveitar o que já existe em vez de inventar caminho novo:
- o PDV **já** tem API própria, banco próprio, réplica e outbox (ADR-001/002/004). Hospedar
  isso localmente é mudar onde o processo roda, não como o sistema pensa;
- a sincronização já é por **eventos versionados e idempotentes** — o mecanismo que faz o
  offline funcionar é o mesmo que já existe para o PDV não depender do CRM;
- alternativa considerada e **descartada**: PWA + IndexedDB com fila no navegador. Resolve
  queda curta, mas duplicaria em JS regras que hoje vivem no servidor (RBAC, validação,
  cascata de compras) — e ADR-010 existe justamente para impedir regra duplicada.

**Banco local: SQLite, com uma restrição medida.** Spike executado em 2026-08-30 sobre o
schema real do PDV (15 modelos):
- `@db.Decimal(x,y)` **não** é aceito pelo conector SQLite; o `Decimal` escalar é. `Json`
  passa. Uma coluna `String[]` (`Impressora.formasAutoImprimir`) precisa virar texto.
- Ida e volta de dinheiro **exato** para `1234.56`, `0.07`, `19.99`, `0.1`, `0.2`, e
  `0.1 + 0.2 = 0.3` em decimal.js.
- **MAS**: fisicamente a coluna é `real` (float64). `SELECT SUM(precoVenda)` no SQLite
  devolve `0.30000000000000004`.

→ **Restrição que passa a valer:** dinheiro nunca é agregado pelo BANCO no caminho offline.
Soma é em JS, com decimal.js. Hoje isso já é verdade por acaso — o único agregado do
pdv-api é um `_count` — e vira regra explícita: `_sum` sobre dinheiro é proibido no PDV.

**Fases.**
1. **PerseuPDV Desktop offline.** Embarca pdv-api + SQLite; vende com a máquina desconectada
   de tudo; drena o outbox quando volta. É onde parar custa dinheiro na hora.
2. **CRM: leitura offline + fila de lançamentos.** Cache local para consulta e enfileiramento
   de *criações* (despesa, receita, pedido), que são o caso conflito-leve.
3. **CRM: edição offline** — só depois de fase 2 em uso real. Editar e apagar concorrente
   exige resolução de conflito de verdade; dado financeiro duplicado ou fora de ordem é pior
   que lançamento atrasado.

**Consequências que assumimos.**
- Dois bancos por instalação de desktop (local e central) e um caminho de sincronização a
  mais para manter — é o custo de não depender de rede.
- O binário do desktop cresce: passa a levar runtime de servidor e engine do Prisma.
- Segurança muda de forma: o banco local guarda dados do tenant no disco do caixa. Precisa de
  decisão sobre criptografia em repouso antes da Fase 1 ir para cliente.
- Migrations passam a rodar na máquina do cliente, no primeiro boot da versão nova.

**Achado durante a Fase 1 — duas instâncias de PDV DIVIDEM os eventos.**
`FILA_CRM_PARA_PDV` é fila de TRABALHO do BullMQ, não pub/sub: cada evento vai
para UM consumidor. Com o servidor da loja e um PerseuPDV Desktop em modo local
ligados ao mesmo Redis, o catálogo se reparte entre os dois bancos — metade em
cada um, sem erro nenhum aparecer. Custou duas investigações, e das duas o
sintoma foi "o produto não atualizou".

Mitigação aplicada: em modo SQLite o consumidor é OPT-IN (`PDV_CONSUMIR_BUS=1`).
Fan-out real para N instâncias exige **uma fila por consumidor**, o que muda o
publisher do CRM — decisão em aberto, a ser resolvida antes de um cliente ter
servidor de loja E caixas em modo local ao mesmo tempo.

**Onde no código.** `apps/pdv-desktop/` (Fase 1), `apps/pdv-api/prisma/` (variante SQLite),
`packages/contracts` (eventos, inalterados).

---

## ADR-020 — Permissão de módulo resolve a empresa do RECURSO, não só do query/body

**Status:** Aceito e implementado (2026-09-04). Endurece o
[ADR-011](#adr-011--rbac-real-fonte-única) e complementa o
[ADR-019](#adr-019--escopo-de-tenant-vem-do-token-master-é-dono-do-grupo-não-da-plataforma).

**Contexto.** Auditoria de 2026-09-03. O `requireModulo` (`middleware/auth.ts`) resolvia
a empresa-alvo lendo `empresaId` **só de query e body**:

```ts
const empresaId = q?.['empresaId'] ?? (b && typeof b['empresaId'] === 'string' ? ... : undefined);
if (!temPermissaoModulo(user, empresaId, modulo, acao)) { ... }
```

Em toda rota `/:id` — a maioria das rotas de módulo — o `empresaId` não está na query nem
no corpo: está implícito no recurso. Então `empresaId` virava `undefined` e o
`temPermissaoModulo` caía no ramo permissivo: *basta ter a permissão em **qualquer**
empresa do token*.

O isolamento entre tenants nunca esteve em risco (o `podeAcessarEmpresa` da rota continua
valendo, e ele vem do token). O que se perdia era a **granularidade por empresa dentro do
grupo**, que é justamente o que a matriz de permissões promete.

Cenário concreto: staff vinculado a duas lojas do mesmo grupo, com
`{ estoque: ['visualizar','editar'] }` na loja A e apenas `{ estoque: ['visualizar'] }`
na loja B. `PUT /estoque/itens/<item da loja B>` resolvia `acao='editar'`,
`empresaId=undefined`, encontrava `editar` nas permissões de A e liberava. O staff editava
custo e preço de venda de um item onde só tinha leitura — e o preço novo era publicado no
PDV da loja B.

**Por que não foi corrigido junto com os outros achados.** O `requireModulo` roda em ~100%
das rotas de módulo (`comModulo` por prefixo, em `server.ts`). Passar a resolver a empresa
do recurso torna a checagem **mais restritiva** em toda a superfície de uma vez: usuários
que hoje passam por acidente passariam a receber 403 — o que é o comportamento correto,
mas é mudança de comportamento visível, não correção invisível. Uma decisão dessas fica
registrada antes do patch.

**Decisão.**

1. `requireModulo` passa a resolver a empresa nesta ordem: **params** → query → body.
   Isso cobre de graça as rotas `/:empresaId`.
2. Para rotas `/:id`, a empresa vem do **recurso**. O middleware não sabe qual tabela
   consultar sem acoplar-se a cada módulo, então a resolução é declarada no registro:
   `comModulo(rotas, 'estoque', { recurso: 'itemEstoque' })`. Quando declarada, o
   middleware carrega `empresaId` do registro e usa esse valor.
3. Sem `recurso` declarado e sem `empresaId` em params/query/body, o comportamento
   permissivo antigo é mantido — a migração é incremental, módulo a módulo, e não
   quebra tudo de uma vez.
4. O `podeAcessarEmpresa` da rota **continua obrigatório**. Esta ADR trata de permissão
   granular, não de isolamento de tenant; um não substitui o outro.

**Consequência.** Custo de uma consulta por request nas rotas com `recurso` declarado. Em
troca, a matriz de permissões por empresa passa a valer de fato nas rotas por id — hoje
ela é honesta apenas nas rotas que recebem `empresaId` explicitamente.

**Onde no código.** `apps/api/src/middleware/auth.ts` (`requireModulo`),
`apps/api/src/server.ts` (`comModulo` e os registros), `apps/api/tests/auditoria-permissoes.test.ts`.
