/**
 * Sobe o pdv-api DENTRO do PerseuPDV Desktop, sobre SQLite (ADR-020, Fase 1).
 *
 * É o que separa "aplicativo que abre um site" de "programa que funciona sem
 * rede": o caixa passa a ter servidor e banco na própria máquina. Com a internet
 * fora, ou até com a rede da loja fora, a venda acontece; os eventos ficam na
 * outbox e sobem sozinhos quando a conexão volta.
 *
 * ── Decisões que não são óbvias ──
 *
 * PORTA ESCOLHIDA NA HORA. Porta fixa numa máquina de caixa é convite a conflito
 * — o próprio pdv-api de desenvolvimento usa 3002. Pedimos ao sistema uma porta
 * livre e passamos o endereço ao front pelo preload; por isso o `api.ts` do
 * pdv-web resolve a base em tempo de execução, e não no build.
 *
 * SÓ EM 127.0.0.1. O servidor não escuta na rede: ninguém de fora fala com o
 * banco do caixa. Se a loja quiser um servidor compartilhado, esse é o outro
 * modo (`servidor`), que continua existindo.
 *
 * ESPERAR O /health ANTES DE ABRIR A JANELA. Abrir a tela antes do servidor
 * responder daria erro de conexão na cara do operador em toda abertura — e o
 * operador não tem como saber que era só questão de esperar.
 *
 * ⚠️ LIMITE CONHECIDO: hoje isto roda o pdv-api pelo CÓDIGO-FONTE, via tsx, o
 * que serve para desenvolvimento e para esta validação. Empacotar de verdade
 * exige compilar o servidor e levar junto os engines do Prisma — está registrado
 * como o passo seguinte no README, e não pretendo que já esteja resolvido.
 */
const { spawn } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const net = require('node:net');
const http = require('node:http');

const RAIZ = path.resolve(__dirname, '../../..');
const PDV_API = path.join(RAIZ, 'apps/pdv-api');

/** Pede uma porta livre ao sistema em vez de torcer para uma fixa estar livre. */
function portaLivre() {
  return new Promise((ok, erro) => {
    const s = net.createServer();
    s.unref();
    s.on('error', erro);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
}

function esperarSaude(porta, tentativas = 60) {
  return new Promise((ok, erro) => {
    const tentar = (n) => {
      const req = http.get({ host: '127.0.0.1', port: porta, path: '/health', timeout: 1000 }, (res) => {
        res.resume();
        if (res.statusCode === 200) return ok();
        proximo(n);
      });
      req.on('error', () => proximo(n));
      req.on('timeout', () => { req.destroy(); proximo(n); });
    };
    const proximo = (n) => {
      if (n <= 0) return erro(new Error('o servidor local não respondeu a tempo'));
      setTimeout(() => tentar(n - 1), 500);
    };
    tentar(tentativas);
  });
}

/** Cria o banco local na primeira execução (e depois de atualizar o schema). */
function prepararBanco(arquivoDb) {
  return new Promise((ok, erro) => {
    const p = spawn(
      process.execPath,
      [path.join(RAIZ, 'node_modules/prisma/build/index.js'), 'db', 'push',
       '--schema', path.join(PDV_API, 'prisma/schema.sqlite.prisma'), '--skip-generate'],
      { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', PDV_SQLITE_URL: `file:${arquivoDb}` }, stdio: 'pipe' },
    );
    let saida = '';
    p.stdout.on('data', (d) => { saida += d; });
    p.stderr.on('data', (d) => { saida += d; });
    p.on('close', (code) => (code === 0 ? ok() : erro(new Error('falha ao preparar o banco local: ' + saida.slice(-300)))));
  });
}

let processo = null;

/**
 * @param {string} pastaDados diretório de dados do app (userData)
 * @param {string|null} servidorCentral URL do CRM/loja para drenar a outbox (opcional)
 * @returns {Promise<{ url: string, arquivoDb: string }>}
 */
async function iniciar(pastaDados, servidorCentral) {
  const arquivoDb = path.join(pastaDados, 'pdv-local.db');
  fs.mkdirSync(pastaDados, { recursive: true });
  await prepararBanco(arquivoDb);

  const porta = await portaLivre();
  processo = spawn(
    process.execPath,
    [path.join(RAIZ, 'node_modules/tsx/dist/cli.mjs'), path.join(PDV_API, 'src/server.ts')],
    {
      cwd: PDV_API,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        PDV_BANCO: 'sqlite',
        PDV_SQLITE_URL: `file:${arquivoDb}`,
        PORT: String(porta),
        HOST: '127.0.0.1',
        NODE_ENV: 'production',
        // Sem segredo configurado o servidor local gera um por instalação: é o
        // caixa falando consigo mesmo, e um segredo fixo em código seria pior.
        JWT_SECRET: process.env.PDV_JWT_SECRET ?? require('node:crypto').randomBytes(32).toString('hex'),
        ...(servidorCentral ? { REDIS_URL: servidorCentral } : {}),
      },
      stdio: 'pipe',
    },
  );
  processo.stdout.on('data', (d) => process.stdout.write('[pdv-local] ' + d));
  processo.stderr.on('data', (d) => process.stderr.write('[pdv-local] ' + d));

  await esperarSaude(porta);
  return { url: `http://127.0.0.1:${porta}`, arquivoDb };
}

function parar() {
  if (processo && !processo.killed) processo.kill();
  processo = null;
}

module.exports = { iniciar, parar };
