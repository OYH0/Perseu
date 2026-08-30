// Ponte mínima e explícita entre a página e o processo principal.
// contextIsolation permanece ligado: a página NÃO tem acesso a Node.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('perseuPdv', {
  obterServidor: () => ipcRenderer.invoke('perseu-pdv:obter-servidor'),
  definirServidor: (url) => ipcRenderer.invoke('perseu-pdv:definir-servidor', url),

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
