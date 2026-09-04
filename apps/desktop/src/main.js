/**
 * Perseu Desktop — processo principal.
 *
 * Arquitetura: SHELL. O app não empacota o front nem o banco; ele abre o CRM
 * servido pelo servidor do cliente (VPS, servidor local ou máquina da loja).
 * Vantagens: o .exe nunca fica defasado em relação ao deploy, e não há duas
 * versões de regra de negócio para manter (ADR-010: nada de lógica duplicada).
 *
 * A URL do servidor é perguntada na 1ª execução e fica em
 * %APPDATA%/perseu-desktop/config.json.
 */
const { app, BrowserWindow, Menu, dialog, shell, ipcMain, Notification } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

// Nome explícito ANTES de qualquer getPath: empacotado, o Electron derivaria o
// userData de "@perseu/desktop" (nome do pacote no monorepo) e a config
// cairia numa pasta diferente da do modo dev. Fixando aqui, o caminho é sempre
// %APPDATA%/Perseu — em dev e em produção.
app.setName('Perseu');

const CONFIG = path.join(app.getPath('userData'), 'config.json');

function lerConfig() {
  try {
    // remove BOM: editores do Windows (e o PowerShell) gravam UTF-8 com BOM,
    // e JSON.parse rejeita — a config viraria "inexistente" silenciosamente.
    const bruto = fs.readFileSync(CONFIG, 'utf8').replace(/^﻿/, '');
    return JSON.parse(bruto);
  } catch { return {}; }
}
function gravarConfig(cfg) {
  fs.mkdirSync(path.dirname(CONFIG), { recursive: true });
  fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2), 'utf8');
}

let janela = null;

function criarJanela() {
  janela = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 380,           // o front é responsivo: aceita janela estreita
    minHeight: 560,
    backgroundColor: '#0A0A0F',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  janela.once('ready-to-show', () => janela.show());

  // Links externos abrem no navegador do sistema, não dentro do app.
  janela.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  const { servidor } = lerConfig();
  if (servidor) carregarServidor(servidor);
  else janela.loadFile(path.join(__dirname, 'configurar.html'));

  janela.webContents.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (code === -3) return; // abortado (navegação normal)
    // Sem checar isMainFrame, a falha de um subframe (imagem, iframe) levava a JANELA
    // INTEIRA para a página de erro, carregando a URL do subframe na query string.
    if (!isMainFrame) return;
    janela.loadFile(path.join(__dirname, 'erro.html'), {
      query: { motivo: `${desc} (${code})`, url: String(url) },
    });
  });
}

function carregarServidor(url) {
  const limpa = String(url).replace(/\/+$/, '');
  janela.loadURL(limpa);
}

function menu() {
  return Menu.buildFromTemplate([
    {
      label: 'Arquivo',
      submenu: [
        { label: 'Recarregar', accelerator: 'F5', click: () => janela?.reload() },
        {
          label: 'Configurar servidor…',
          click: () => janela?.loadFile(path.join(__dirname, 'configurar.html')),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Sair' },
      ],
    },
    {
      label: 'Exibir',
      submenu: [
        { role: 'zoomIn', label: 'Aumentar zoom' },
        { role: 'zoomOut', label: 'Diminuir zoom' },
        { role: 'resetZoom', label: 'Zoom padrão' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Tela cheia' },
        { role: 'toggleDevTools', label: 'Ferramentas de desenvolvedor' },
      ],
    },
    {
      label: 'Ajuda',
      submenu: [
        {
          label: 'Sobre',
          click: () =>
            dialog.showMessageBox(janela, {
              type: 'info',
              title: 'Perseu Desktop',
              message: `Perseu Desktop ${app.getVersion()}`,
              detail: `Servidor: ${lerConfig().servidor ?? '(não configurado)'}\nElectron ${process.versions.electron}`,
            }),
        },
      ],
    },
  ]);
}

// Ponte com a tela de configuração (contextIsolation ligado).
//
// O `preload` é da BrowserWindow, não da página: `window.perseu` também existe no CRM
// remoto carregado por carregarServidor(). Só `notificar` precisa disso — a ponte de
// CONFIGURAÇÃO precisa ser recusada para páginas remotas, senão um XSS dentro do CRM
// chamava definirServidor('http://servidor-do-atacante/'), isso era gravado no
// config.json e, na abertura seguinte, o app carregava a tela de login do atacante com
// a marca certa. Persistente e invisível.
function ehPaginaLocal(evento) {
  const origem = evento?.senderFrame?.url ?? '';
  return origem.startsWith('file://');
}

ipcMain.handle('perseu:obter-servidor', (e) => {
  if (!ehPaginaLocal(e)) return '';
  return lerConfig().servidor ?? '';
});
ipcMain.handle('perseu:definir-servidor', (e, url) => {
  if (!ehPaginaLocal(e)) return false; // página remota não reconfigura o servidor
  gravarConfig({ ...lerConfig(), servidor: url });
  carregarServidor(url);
  return true;
});

// Notificação nativa. Clicar traz a janela de volta — um aviso que não leva a
// lugar nenhum obriga o usuário a procurar sozinho o que o sistema quis dizer.
ipcMain.handle('perseu:notificar', (_e, { titulo, corpo }) => {
  if (!Notification.isSupported()) return false;
  const n = new Notification({ title: String(titulo ?? 'Perseu'), body: String(corpo ?? ''), urgency: 'critical' });
  n.on('click', () => {
    if (!janela) return;
    if (janela.isMinimized()) janela.restore();
    janela.show();
    janela.focus();
  });
  n.show();
  return true;
});

app.whenReady().then(() => {
  // Windows: sem AppUserModelID a notificação sai como "electron.app.Electron".
  if (process.platform === 'win32') app.setAppUserModelId('com.perseu.desktop');
  Menu.setApplicationMenu(menu());
  criarJanela();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) criarJanela(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
