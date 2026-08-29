// Ponte mínima e explícita entre a tela de configuração e o processo principal.
// contextIsolation permanece ligado: a página NÃO tem acesso a Node.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('perseu', {
  obterServidor: () => ipcRenderer.invoke('perseu:obter-servidor'),
  definirServidor: (url) => ipcRenderer.invoke('perseu:definir-servidor', url),

  /**
   * Notificação nativa do sistema (central do Windows, etc.).
   *
   * Existe porque a Notification API do navegador não serve aqui: dentro do
   * Electron ela depende de permissão que a janela não tem como pedir de forma
   * confiável, e no Windows a notificação precisa sair com a identidade do app
   * (AppUserModelID) para não aparecer como "electron.app". Quem sabe disso é o
   * processo principal — a página só descreve o aviso.
   *
   * A presença de `notificar` é o que o front usa para saber que está rodando no
   * desktop; no navegador comum, `window.perseu` não existe.
   */
  notificar: (titulo, corpo) => ipcRenderer.invoke('perseu:notificar', { titulo, corpo }),

  /** A janela está em primeiro plano? Decide entre toast interno e aviso do SO. */
  janelaEmFoco: () => ipcRenderer.invoke('perseu:janela-em-foco'),
});
