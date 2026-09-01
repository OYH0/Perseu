import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { readdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

const UPLOADS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../uploads');

/**
 * Os testes de upload gravam arquivos DE VERDADE em apps/api/uploads — é o
 * caminho real, e testá-lo com um diretório falso não provaria nada. Mas sem
 * limpar, cada rodada deixa lixo permanente na pasta que o servidor publica.
 * Foi assim que 6 órfãos apareceram antes de alguém notar.
 */
async function limparUploadsDeTeste() {
  const antes = new Set(arquivosIniciais);
  for (const f of await readdir(UPLOADS).catch(() => [])) {
    if (f.startsWith('produto-') && !antes.has(f)) {
      await unlink(path.join(UPLOADS, f)).catch(() => undefined);
    }
  }
}
let arquivosIniciais: string[] = [];

/**
 * Foto do produto: upload, busca e escopo.
 *
 * O que NÃO é testado aqui de propósito: a chamada real aos catálogos externos.
 * Um teste que depende da internet falha por motivo alheio ao código e treina a
 * equipe a ignorar vermelho. As fontes foram verificadas à mão contra GTINs
 * reais; aqui trava-se o que é NOSSO — autorização, validação e efeito.
 */
describe('Imagem do produto', () => {
  beforeAll(async () => {
    await getApp();
    arquivosIniciais = await readdir(UPLOADS).catch(() => []);
  });
  afterAll(async () => { await limparUploadsDeTeste(); await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function criarItem(empresaId: string, gtin?: string) {
    return getPrisma().itemEstoque.create({
      data: {
        empresaId, tipoEstoque: 'geral', nome: 'Produto Teste', categoria: 'Geral',
        quantidadeAtual: 10, quantidadeMinima: 1, custoUnitario: 5,
        ...(gtin ? { gtin } : {}),
      },
    });
  }

  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'); // cabeçalho PNG válido
  function multipart(buf: Buffer, mimetype = 'image/png') {
    const b = '----teste';
    const corpo = Buffer.concat([
      Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="f.png"\r\nContent-Type: ${mimetype}\r\n\r\n`),
      buf,
      Buffer.from(`\r\n--${b}--\r\n`),
    ]);
    return { payload: corpo, headers: { 'content-type': `multipart/form-data; boundary=${b}` } };
  }

  it('rejeita arquivo cujo CONTEÚDO não é imagem, mesmo declarando image/png', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id);
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    // O mimetype vem do cliente e é forjável — aqui é um executável disfarçado.
    const falso = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00', 'binary');
    const res = await app.inject({
      method: 'POST', url: `/estoque/itens/${item.id}/imagem`,
      headers: { authorization: `Bearer ${token}`, ...multipart(falso).headers },
      payload: multipart(falso).payload,
    });
    expect(res.statusCode).toBe(415);
  });

  it('grava a foto e o item passa a apontar para um arquivo NOSSO', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id);
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const m = multipart(png);
    const res = await app.inject({
      method: 'POST', url: `/estoque/itens/${item.id}/imagem`,
      headers: { authorization: `Bearer ${token}`, ...m.headers }, payload: m.payload,
    });
    expect(res.statusCode).toBe(200);
    // Caminho servido por nós — nunca uma URL externa.
    expect(res.json().imagemUrl).toMatch(/^\/uploads\/produto-/);

    const depois = await getPrisma().itemEstoque.findUnique({ where: { id: item.id } });
    expect(depois!.imagemUrl).toBe(res.json().imagemUrl);
  });

  it('busca exata exige código de barras — e diz isso em vez de falhar genérico', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id); // sem gtin
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({
      method: 'GET', url: `/estoque/itens/${item.id}/imagem/sugestoes?fonte=gtin`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('sem_gtin');
  });

  it('busca por nome sem chave configurada explica o que fazer', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id);
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({
      method: 'GET', url: `/estoque/itens/${item.id}/imagem/sugestoes?fonte=nome`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('sem_credencial');
    expect(res.json().error).toMatch(/GOOGLE_CSE_KEY/);
  });

  /** ADR-019: id não é autorização. Item de outro tenant não pode ser tocado. */
  it('não deixa alterar a foto de item de outra empresa', async () => {
    const seed = await seedSimples();
    const alheio = await criarItem(seed.empresaB.id);
    const app = await getApp();
    // staff só tem acesso à empresa A
    const token = await login(seed.staff.email, seed.staff.senha);

    const m = multipart(png);
    const res = await app.inject({
      method: 'POST', url: `/estoque/itens/${alheio.id}/imagem`,
      headers: { authorization: `Bearer ${token}`, ...m.headers }, payload: m.payload,
    });
    expect(res.statusCode).toBe(403);

    const del = await app.inject({
      method: 'DELETE', url: `/estoque/itens/${alheio.id}/imagem`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(del.statusCode).toBe(403);
  });

  it('remover a foto zera o campo', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id);
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const m = multipart(png);
    await app.inject({ method: 'POST', url: `/estoque/itens/${item.id}/imagem`, headers: { authorization: `Bearer ${token}`, ...m.headers }, payload: m.payload });
    const res = await app.inject({ method: 'DELETE', url: `/estoque/itens/${item.id}/imagem`, headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const depois = await getPrisma().itemEstoque.findUnique({ where: { id: item.id } });
    expect(depois!.imagemUrl).toBeNull();
  });
});
