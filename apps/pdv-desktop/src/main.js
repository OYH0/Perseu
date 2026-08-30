/**
 * PerseuPDV Desktop — processo principal.
 *
 * Mesma arquitetura do desktop do CRM (ADR-010: nada de lógica duplicada): é um
 * SHELL. Não empacota o front nem o banco; abre o PDV servido pelo servidor da
 * loja. O instalador nunca fica defasado em relação ao deploy.
 *
 * ── O que difere do shell do CRM, e por quê ──
 *
 * Este aplicativo fica aberto o dia inteiro numa máquina de caixa, operado por
 * quem está atendendo alguém. Três consequências, todas deliberadas:
 *
 * 1. Abre MAXIMIZADO e tem tela cheia em F11. Caixa não redimensiona janela.
 * 2. Recarregar (F5) some da barra e do atalho. No CRM recarregar é inofensivo;
 *    aqui apaga o carrinho, que só existe em memória (ver item 3).
 * 3. FECHAR COM VENDA ABERTA PEDE CONFIRMAÇÃO. O carrinho do PDV é `useState`
 *    puro — sessão, loja e autolock persistem em localStorage, o carrinho não.
 *    Fechar no meio de uma venda perde os itens já bipados, e o operador
 *    descobre isso com o cliente na frente. O shell não adivinha esse estado: o
 *    próprio PDV avisa por `window.perseuPdv.vendaEmAndamento(bool)` sempre que
 *    o carrinho muda. Sem venda aberta, fecha direto — confirmação que aparece
 *    sempre é confirmação que ninguém lê.
 *
 * A URL do servidor fica em <userData>/config.json, como no CRM.
 */
const { app, BrowserWindow, Menu, dialog, shell, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

// Nome explícito ANTES de qualquer getPath: empacotado, o Electron derivaria o
// userData de "@perseu/pdv-desktop" (nome no monorepo) e a config cairia numa
// pasta diferente da do modo dev.
app.setName('PerseuPDV');

const CONFIG = path.join(app.getPath('userData'), 'config.json');

function lerConfig() {
  try {
    // remove BOM: editores do Windows gravam UTF-8 com BOM e JSON.parse rejeita,
    // fazendo a config virar "inexistente" em silêncio.
    return JSON.parse(fs.readFileSync(CONFIG, 'utf8').replace(/^﻿/, ''));
  } catch { return {}; }
}
function gravarConfig(cfg) {
  fs.mkdirSync(path.dirname(CONFIG), { recursive: true });
  fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2), 'utf8');
}

let janela = null;
/** Há itens no carrinho? Informado pelo próprio PDV (ver preload). */
let vendaAberta = false;
/** Evita reentrar no handler de close depois que o usuário confirmou. */
let fechamentoConfirmado = false;

function criarJanela() {
  janela = new BrowserWindow({
    width: 1366,
    height: 800,
    minWidth: 900,      // abaixo disso a grade do caixa não cabe
    minHeight: 600,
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

  janela.maximize();
  janela.once('ready-to-show', () => janela.show());

  // Link externo sai para o navegador do sistema em vez de sequestrar a tela do
  // caixa — no meio de um atendimento, uma janela inesperada é um problema.
  janela.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  janela.on('close', (e) => {
    if (!vendaAberta || fechamentoConfirmado) return;
    e.preventDefault();
    const r = dialog.showMessageBoxSync(janela, {
      type: 'warning',
      buttons: ['Continuar a venda', 'Fechar mesmo assim'],
      defaultId: 0,
      cancelId: 0,
      title: 'Venda em andamento',
      message: 'Há itens no carrinho.',
      detail: 'Fechar agora descarta a venda que está sendo montada. Os itens já bipados serão perdidos.',
    });
    if (r === 1) { fechamentoConfirmado = true; janela.close(); }
  });

  const { servidor } = lerConfig();
  if (servidor) carregarServidor(servidor);
  else janela.loadFile(path.join(__dirname, 'configurar.html'));

  janela.webContents.on('did-fail-load', (_e, code, desc, url) => {
    if (code === -3) return; // navegação abortada, não é falha
    janela.loadFile(path.join(__dirname, 'erro.html'), {
      query: { motivo: `${desc} (${code})`, url: String(url) },
    });
  });

  // Trocar de tela zera o aviso: a página nova ainda não tem carrinho.
  janela.webContents.on('did-start-navigation', (_e, _u, _h, isMainFrame) => {
    if (isMainFrame) vendaAberta = false;
  });
}

function carregarServidor(url) {
  janela.loadURL(String(url).replace(/\/+$/, ''));
}

function menu() {
  return Menu.buildFromTemplate([
    {
      label: 'Arquivo',
      submenu: [
        {
          label: 'Tela cheia',
          accelerator: 'F11',
          click: () => janela?.setFullScreen(!janela.isFullScreen()),
        },
        {
          label: 'Configurar servidor…',
          click: () => janela?.loadFile(path.join(__dirname, 'configurar.html')),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Sair' },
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
              title: 'PerseuPDV Desktop',
              message: `PerseuPDV Desktop ${app.getVersion()}`,
              detail: `Servidor: ${lerConfig().servidor ?? '(não configurado)'}\nElectron ${process.versions.electron}`,
            }),
        },
      ],
    },
  ]);
}

// Ponte com a tela de configuração e com o PDV (contextIsolation ligado).
ipcMain.handle('perseu-pdv:obter-servidor', () => lerConfig().servidor ?? '');
ipcMain.handle('perseu-pdv:definir-servidor', (_e, url) => {
  gravarConfig({ ...lerConfig(), servidor: url });
  carregarServidor(url);
  return true;
});
ipcMain.on('perseu-pdv:venda-em-andamento', (_e, aberta) => { vendaAberta = !!aberta; });

app.whenReady().then(() => {
  if (process.platform === 'win32') app.setAppUserModelId('com.perseu.pdv');
  Menu.setApplicationMenu(menu());
  criarJanela();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) criarJanela(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
