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
 * ── DOIS MODOS (ADR-020) ──
 *
 * `local`   — o aplicativo sobe o pdv-api e o banco SQLite na própria máquina.
 *             Vende com a internet fora e com a rede da loja fora. É o modo que
 *             faz deste um programa de verdade, e não um navegador disfarçado.
 * `servidor`— casca sobre o PDV servido pela loja. Continua existindo porque um
 *             cliente com servidor local e vários caixas quer UM banco só, não um
 *             por máquina.
 *
 * A escolha e a URL ficam em <userData>/config.json.
 */
const { app, BrowserWindow, Menu, dialog, shell, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const servidorLocal = require('./servidor-local');
const estatico = require('./estatico');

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
/** Endereço do pdv-api local, quando em modo `local`. */
let apiUrlLocal = null;
/** Há itens no carrinho? Informado pelo próprio PDV (ver preload). */
let vendaAberta = false;
/** Evita reentrar no handler de close depois que o usuário confirmou. */
let fechamentoConfirmado = false;

function criarJanela(urlInicial) {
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
      // O front descobre a API por aqui: em modo local a porta só existe em
      // tempo de execução (ver servidor-local.js), então não dá para fixá-la no
      // build do pdv-web.
      additionalArguments: apiUrlLocal ? [`--perseu-api=${apiUrlLocal}`] : [],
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

  if (urlInicial) janela.loadURL(urlInicial);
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
          /**
           * Recarregar EXISTE, mas passa pela mesma guarda de venda aberta.
           *
           * Eu tinha removido o atalho inteiro porque recarregar apaga o
           * carrinho. Foi longe demais: sem nenhuma forma de recarregar, o app
           * seguiu exibindo a versão que carregou na abertura mesmo depois de o
           * servidor ter sido atualizado — e parecia que nada havia mudado. O
           * problema nunca foi recarregar; era recarregar SEM AVISO no meio de
           * um atendimento. Com a confirmação, o risco some e a função volta.
           */
          label: 'Recarregar',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (vendaAberta) {
              const r = dialog.showMessageBoxSync(janela, {
                type: 'warning',
                buttons: ['Continuar a venda', 'Recarregar mesmo assim'],
                defaultId: 0,
                cancelId: 0,
                title: 'Venda em andamento',
                message: 'Há itens no carrinho.',
                detail: 'Recarregar descarta a venda que está sendo montada.',
              });
              if (r !== 1) return;
            }
            vendaAberta = false;
            janela?.webContents.reloadIgnoringCache();
          },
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
ipcMain.handle('perseu-pdv:obter-config', () => {
  const c = lerConfig();
  return { modo: c.modo ?? 'local', servidor: c.servidor ?? '' };
});

ipcMain.handle('perseu-pdv:definir-config', async (_e, cfg) => {
  gravarConfig({ ...lerConfig(), modo: cfg.modo, servidor: cfg.servidor || null });
  // Trocar de modo muda o que sobe (servidor local ou não), e isso é feito no
  // boot. Reiniciar é mais honesto que tentar remendar o processo em execução —
  // e acontece uma vez, na configuração.
  servidorLocal.parar(); estatico.parar();
  app.relaunch();
  app.exit(0);
  return true;
});
ipcMain.on('perseu-pdv:venda-em-andamento', (_e, aberta) => { vendaAberta = !!aberta; });

/**
 * Prepara o que a janela vai carregar, conforme o modo configurado.
 *
 * Em modo local a ordem importa: banco → API → estático → janela. Abrir a tela
 * antes de o servidor responder daria erro de conexão na cara do operador em
 * toda abertura, e ele não teria como saber que era só esperar.
 */
async function prepararDestino() {
  const cfg = lerConfig();

  if (cfg.modo !== 'local') return cfg.servidor ?? null;

  const dist = path.resolve(__dirname, '../../pdv-web/dist');
  const { url } = await servidorLocal.iniciar(path.join(app.getPath('userData'), 'dados'), cfg.servidor ?? null);
  apiUrlLocal = url;
  return await estatico.iniciar(dist);
}

app.whenReady().then(async () => {
  if (process.platform === 'win32') app.setAppUserModelId('com.perseu.pdv');
  Menu.setApplicationMenu(menu());

  let destino = null;
  try {
    destino = await prepararDestino();
  } catch (e) {
    // Falha aqui é do caixa não abrir. Mostrar o motivo é melhor que uma janela
    // em branco que ninguém sabe interpretar.
    dialog.showErrorBox('PerseuPDV', `Não foi possível iniciar o modo local.\n\n${e.message}`);
  }

  criarJanela(destino);
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) criarJanela(destino); });
});

// Derruba o servidor local junto com o app: processo órfão segurando o banco
// impediria a próxima abertura.
app.on('before-quit', () => { servidorLocal.parar(); estatico.parar(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
