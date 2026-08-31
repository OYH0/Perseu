# PerseuPDV Desktop

Aplicativo de caixa para Windows e Linux. É um **shell** (Electron) sobre o PDV
web servido pelo servidor da loja — não empacota front nem banco, então nunca
fica defasado em relação ao deploy (ADR-010).

## Dois modos

Escolhidos na primeira execução, na própria tela de configuração:

**Este computador é o caixa** (local) — o aplicativo sobe o `pdv-api` e um banco
SQLite na própria máquina. Vende com a internet fora e com a rede da loja fora.
As vendas ficam na outbox e sobem sozinhas quando a conexão volta (ADR-020). O
endereço do servidor é opcional aqui: serve só para sincronizar.

**Usar o servidor da loja** (servidor) — casca sobre o PDV servido pela loja.
Vários caixas no mesmo banco; se a rede da loja cair, este caixa para. Continua
existindo porque um cliente com servidor próprio quer UM banco, não um por
máquina.

O servidor local escuta só em `127.0.0.1`: o banco do caixa não fica exposto à
rede da loja.

## Rodar em desenvolvimento

```bash
npm run dev -w @perseu/pdv-desktop
```

Na primeira execução ele pergunta o endereço do servidor. Em desenvolvimento é
`http://localhost:5174`; numa loja, o servidor local, algo como
`http://192.168.0.10:8080`. Fica salvo em `<userData>/config.json` e pode ser
trocado em **Arquivo → Configurar servidor**.

## Gerar instalador

```bash
npm run build:win  -w @perseu/pdv-desktop   # NSIS + portable
npm run build:linux -w @perseu/pdv-desktop  # AppImage
```

## O que difere do desktop do CRM

Não é o mesmo aplicativo com outro ícone. O caixa tem exigências próprias:

- **Abre maximizado**, com tela cheia em F11. Quem opera não redimensiona janela.
- **Recarregar (Ctrl+R) passa pela guarda de venda aberta.** No CRM recarregar é
  inofensivo; aqui apaga o carrinho — então avisa antes, em vez de não existir.
- **Fechar com venda aberta pede confirmação.** O carrinho do PDV vive só em
  memória — sessão, loja e autolock persistem, os itens bipados não. O shell não
  adivinha isso: o próprio PDV avisa por `window.perseuPdv.vendaEmAndamento()`
  sempre que o carrinho muda. Sem venda aberta, fecha direto — confirmação que
  aparece sempre é confirmação que ninguém lê.

No navegador comum o PDV cai no `beforeunload`, com o texto genérico do
navegador. Funciona, mas é o motivo de existir a versão desktop.

## O que ainda NÃO está pronto no modo local

Honestidade sobre o estado, para ninguém prometer ao cliente o que não existe:

- **Empacotamento.** Hoje o modo local executa o `pdv-api` a partir do
  CÓDIGO-FONTE, via `tsx`, e depende do `node_modules` do monorepo. Serve para
  desenvolvimento e para a validação já feita. Gerar instalador exige compilar o
  servidor e levar junto os engines do Prisma — é o próximo passo.
- **Primeiro uso.** Um banco local recém-criado está VAZIO: sem operador,
  ninguém entra. O catálogo e os operadores chegam do CRM por evento, então a
  primeira carga precisa de rede uma vez. Falta a tela de pareamento inicial.
- **Criptografia em repouso.** O banco local guarda dados do tenant no disco do
  caixa, sem cifra. A ADR-020 registra isso como decisão pendente antes de ir
  para cliente.

## Impressão

Continua desacoplada (ADR-006): quem imprime é o Print Service, pelo mesmo
contrato do PDV web. Este shell não interfere.
