// Ponte mínima e explícita entre a página e o processo principal.
// contextIsolation permanece ligado: a página NÃO tem acesso a Node.
const { contextBridge, ipcRenderer } = require('electron');

// Em modo local o processo principal injeta a URL da API por argumento — a porta
// é escolhida na hora (ver servidor-local.js), então o front não pode tê-la fixa.
const argApi = process.argv.find((a) => a.startsWith('--perseu-api='));

contextBridge.exposeInMainWorld('perseuPdv', {
  /** Endereço do pdv-api local; `undefined` quando o app é casca sobre a loja. */
  apiUrl: argApi ? argApi.slice('--perseu-api='.length) : undefined,

  /** Config completa (modo + servidor) — a tela de configuração precisa dos dois. */
  obterConfig: () => ipcRenderer.invoke('perseu-pdv:obter-config'),
  definirConfig: (cfg) => ipcRenderer.invoke('perseu-pdv:definir-config', cfg),

  /**
   * Informa se há venda sendo montada (carrinho com itens).
   *
   * O shell precisa disso para decidir se pergunta antes de fechar. Ele não tem
   * como saber sozinho: o carrinho vive na memória do React. `send` e não
   * `invoke` de propósito — é um aviso, não uma pergunta, e não deve fazer o
   * PDV esperar por resposta a cada item bipado.
   *
   * A presença de `perseuPdv` também é como o PDV sabe que está no desktop; no
   * navegador comum ele cai no `beforeunload`.
   */
  vendaEmAndamento: (aberta) => ipcRenderer.send('perseu-pdv:venda-em-andamento', !!aberta),
});
