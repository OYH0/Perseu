# PerseuPDV Desktop

Aplicativo de caixa para Windows e Linux. É um **shell** (Electron) sobre o PDV
web servido pelo servidor da loja — não empacota front nem banco, então nunca
fica defasado em relação ao deploy (ADR-010).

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
- **Sem recarregar (F5)**. No CRM recarregar é inofensivo; aqui apaga o carrinho.
- **Fechar com venda aberta pede confirmação.** O carrinho do PDV vive só em
  memória — sessão, loja e autolock persistem, os itens bipados não. O shell não
  adivinha isso: o próprio PDV avisa por `window.perseuPdv.vendaEmAndamento()`
  sempre que o carrinho muda. Sem venda aberta, fecha direto — confirmação que
  aparece sempre é confirmação que ninguém lê.

No navegador comum o PDV cai no `beforeunload`, com o texto genérico do
navegador. Funciona, mas é o motivo de existir a versão desktop.

## Impressão

Continua desacoplada (ADR-006): quem imprime é o Print Service, pelo mesmo
contrato do PDV web. Este shell não interfere.
