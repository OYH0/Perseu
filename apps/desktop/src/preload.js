// Ponte mínima e explícita entre a tela de configuração e o processo principal.
// contextIsolation permanece ligado: a página NÃO tem acesso a Node.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('perseu', {
  obterServidor: () => ipcRenderer.invoke('perseu:obter-servidor'),
  definirServidor: (url) => ipcRenderer.invoke('perseu:definir-servidor', url),
});
