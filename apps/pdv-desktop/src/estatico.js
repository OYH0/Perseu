/**
 * Serve o PDV web a partir do disco, em 127.0.0.1.
 *
 * POR QUE NÃO `loadFile` COM file://
 * O build do Vite referencia os assets por caminho ABSOLUTO (`/assets/...`).
 * Sob `file://` isso aponta para a raiz do sistema de arquivos e a tela fica em
 * branco — falha silenciosa, sem erro visível para quem está no caixa. Servir por
 * HTTP mantém os caminhos válidos e deixa o SPA se comportar como se comporta em
 * qualquer outro lugar, sem build especial só para o desktop.
 *
 * Escuta só em 127.0.0.1: os arquivos do caixa não ficam expostos à rede da loja.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');

const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function portaLivre() {
  return new Promise((ok, erro) => {
    const s = net.createServer();
    s.unref(); s.on('error', erro);
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); });
  });
}

let servidor = null;

async function iniciar(pastaDist) {
  if (!fs.existsSync(path.join(pastaDist, 'index.html'))) {
    throw new Error(`build do PDV web não encontrado em ${pastaDist}`);
  }
  const porta = await portaLivre();

  servidor = http.createServer((req, res) => {
    const semQuery = decodeURIComponent((req.url || '/').split('?')[0]);
    // Impede sair da pasta do build por "../" na URL.
    const rel = path.normalize(semQuery).replace(/^(\.\.[/\\])+/, '');
    let arquivo = path.join(pastaDist, rel);

    // SPA: rota que não é arquivo cai no index, senão recarregar numa rota
    // interna devolveria 404 no meio do expediente.
    if (!fs.existsSync(arquivo) || fs.statSync(arquivo).isDirectory()) {
      arquivo = path.join(pastaDist, 'index.html');
    }
    if (!arquivo.startsWith(pastaDist)) { res.writeHead(403).end(); return; }

    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arquivo)] ?? 'application/octet-stream' });
    fs.createReadStream(arquivo).pipe(res);
  });

  await new Promise((ok) => servidor.listen(porta, '127.0.0.1', ok));
  return `http://127.0.0.1:${porta}`;
}

function parar() {
  if (servidor) servidor.close();
  servidor = null;
}

module.exports = { iniciar, parar };
