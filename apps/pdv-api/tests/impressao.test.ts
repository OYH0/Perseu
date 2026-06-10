import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, getPrisma, resetDb, seedPdv, criarProduto, login, closeAll, EMP } from './helpers.js';
import { montarTexto } from '../src/modules/impressao/cupom.js';

let token = '';
let produtoId = '';

beforeAll(async () => { await getApp(); });
afterAll(async () => { await closeAll(); });

beforeEach(async () => {
  await resetDb();
  const seed = await seedPdv();
  token = await login(seed.codigo, seed.pin);
  const prod = await criarProduto(EMP, 'Picanha', 10, 50);
  produtoId = prod.id;
});

const auth = (t = token) => ({ authorization: `Bearer ${t}` });

async function vender(forma = 'dinheiro', valorPago?: number) {
  const app = await getApp();
  const res = await app.inject({
    method: 'POST', url: '/vendas', headers: auth(),
    payload: { empresaId: EMP, itens: [{ produtoId, quantidade: 1, precoUnitario: 50 }], formaPagamento: forma, ...(valorPago != null && { valorPago }) },
  });
  return res;
}

describe('cupom builder', () => {
  it('monta texto com loja, itens, total e pagamento', () => {
    const texto = montarTexto({
      vendaId: 'abcd1234', loja: 'PPCELL', operador: 'Caixa', dataHora: '06/06/2026 10:00',
      itens: [{ nome: 'Picanha', quantidade: 1, precoUnitario: 50, subtotal: 50 }],
      subtotal: 50, desconto: 0, total: 50, formaPagamento: 'dinheiro', troco: 10, tipoDocumento: 'cupom_simples',
    });
    expect(texto).toContain('PPCELL');
    expect(texto).toContain('Picanha');
    expect(texto).toContain('TOTAL');
    expect(texto).toContain('Dinheiro');
    expect(texto).toContain('Troco');
  });
});

describe('cupom pós-venda', () => {
  it('sem impressora configurada → modo perguntar e cupom pendente registrado', async () => {
    const res = await vender('dinheiro', 60);
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.cupom).toBeTruthy();
    expect(body.cupom.modo).toBe('perguntar');
    expect(body.cupom.status).toBe('pendente');
    const cupom = await getPrisma().cupom.findFirst({ where: { vendaId: body.vendaId } });
    expect(cupom).toBeTruthy();
    expect(cupom?.texto).toContain('TOTAL');
  });

  it('impressora browser/auto + dinheiro → manda imprimir no navegador', async () => {
    await getPrisma().impressora.create({ data: { empresaId: EMP, nome: 'Caixa 1', tipo: 'browser', modoImpressao: 'auto', formasAutoImprimir: ['dinheiro'] } });
    const res = await vender('dinheiro', 50);
    const body = res.json();
    expect(body.cupom.imprimirNavegador).toBe(true);
  });

  it('PIX não está nas formas auto → não imprime', async () => {
    await getPrisma().impressora.create({ data: { empresaId: EMP, nome: 'Caixa 1', tipo: 'browser', modoImpressao: 'auto', formasAutoImprimir: ['dinheiro'] } });
    const res = await vender('pix');
    const body = res.json();
    expect(body.cupom.imprimirNavegador).toBe(false);
  });

  it('modo não → cupom não_impresso', async () => {
    await getPrisma().impressora.create({ data: { empresaId: EMP, nome: 'Caixa 1', tipo: 'browser', modoImpressao: 'nao' } });
    const res = await vender('dinheiro', 50);
    expect(res.json().cupom.status).toBe('nao_impresso');
  });
});

describe('reimpressão / última venda', () => {
  it('última venda devolve cupom da loja', async () => {
    const v = await vender('dinheiro', 50);
    const vendaId = v.json().vendaId;
    const app = await getApp();
    const res = await app.inject({ method: 'GET', url: `/vendas/ultima?empresaId=${EMP}`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect(res.json().vendaId).toBe(vendaId);
    expect(res.json().cupom.texto).toContain('TOTAL');
  });

  it('reimprimir incrementa contador de reimpressões', async () => {
    const v = await vender('dinheiro', 50);
    const vendaId = v.json().vendaId;
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/imprimir`, headers: auth() });
    expect(res.statusCode).toBe(200);
    const cupom = await getPrisma().cupom.findFirst({ where: { vendaId } });
    expect(cupom?.reimpressoes).toBe(1);
  });
});

describe('CRUD impressoras', () => {
  it('cria, lista e garante padrão única por loja', async () => {
    const app = await getApp();
    const c1 = await app.inject({ method: 'POST', url: '/impressoras', headers: auth(), payload: { empresaId: EMP, nome: 'Caixa 1', tipo: 'browser', padrao: true } });
    expect(c1.statusCode).toBe(201);
    const c2 = await app.inject({ method: 'POST', url: '/impressoras', headers: auth(), payload: { empresaId: EMP, nome: 'Balcão', tipo: 'esc_pos_tcp', ip: '192.168.1.50', porta: 9100, padrao: true } });
    expect(c2.statusCode).toBe(201);
    const lista = await app.inject({ method: 'GET', url: `/impressoras?empresaId=${EMP}`, headers: auth() });
    const data = lista.json().data;
    expect(data.length).toBe(2);
    expect(data.filter((i: { padrao: boolean }) => i.padrao).length).toBe(1); // só uma padrão
  });

  it('impressora de rede sem IP → 400', async () => {
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: '/impressoras', headers: auth(), payload: { empresaId: EMP, nome: 'X', tipo: 'esc_pos_tcp' } });
    expect(res.statusCode).toBe(400);
  });

  it('loja não autorizada → 403', async () => {
    const app = await getApp();
    const res = await app.inject({ method: 'GET', url: '/impressoras?empresaId=22222222-2222-2222-2222-222222222222', headers: auth() });
    expect(res.statusCode).toBe(403);
  });
});
