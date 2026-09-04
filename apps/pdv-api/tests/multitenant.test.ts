import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedPdv, login, closeAll, EMP, EMP_OUTRA, PIN } from './helpers';

/**
 * Isolamento entre lojas no PDV — a mesma classe de falha do ADR-019 no CRM:
 * **id não é autorização, escopo vem do token**.
 *
 * Os dois primeiros casos foram encontrados por auditoria em 2026-09-01 e
 * verificados EXPLORANDO antes da correção. Não são hipóteses:
 *
 * - `GET /lojas` não tinha autenticação NENHUMA e devolvia as empresas de todos
 *   os tenants, com nome do grupo e contagem de produtos;
 * - `POST /caixa/:id/movimento` aceitava sangria no caixa de OUTRA loja — uma
 *   escrita financeira que afeta o fechamento de quem nem soube.
 */
describe('PDV — isolamento entre lojas', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('GET /lojas exige autenticação', async () => {
    await seedPdv();
    const app = await getApp();
    const res = await app.inject({ method: 'GET', url: '/lojas' });
    expect(res.statusCode).toBe(401);
  });

  it('GET /lojas devolve SÓ as lojas do operador, não as dos outros tenants', async () => {
    const seed = await seedPdv();
    const app = await getApp();
    const token = await login(seed.codigo, PIN);

    const res = await app.inject({ method: 'GET', url: '/lojas', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const ids = res.json().data.map((e: { id: string }) => e.id);
    expect(ids).toEqual([EMP]);
    expect(ids).not.toContain(EMP_OUTRA); // a outra loja existe no banco e NÃO pode aparecer
  });

  it('não registra sangria no caixa de outra loja', async () => {
    const seed = await seedPdv();
    const p = getPrisma();
    // Caixa aberto pertencente à OUTRA loja.
    const alheio = await p.caixa.create({
      data: { empresaId: EMP_OUTRA, operador: 'Outro', operadorId: 'x', status: 'aberto', valorAbertura: 100 },
    });
    const app = await getApp();
    const token = await login(seed.codigo, PIN);

    const res = await app.inject({
      method: 'POST', url: `/caixa/${alheio.id}/movimento`,
      headers: { authorization: `Bearer ${token}` },
      payload: { tipo: 'sangria', valor: 50, motivo: 'tentativa cross-tenant' },
    });
    expect(res.statusCode).toBe(403);

    // E o mais importante: nada foi gravado no caixa alheio.
    const movs = await p.movimentoCaixa.count({ where: { caixaId: alheio.id } });
    expect(movs).toBe(0);
  });

  it('não fecha nem lê o log do caixa de outra loja', async () => {
    const seed = await seedPdv();
    const p = getPrisma();
    const alheio = await p.caixa.create({
      data: { empresaId: EMP_OUTRA, operador: 'Outro', operadorId: 'x', status: 'aberto', valorAbertura: 100 },
    });
    const app = await getApp();
    const token = await login(seed.codigo, PIN);
    const h = { authorization: `Bearer ${token}` };

    const fechar = await app.inject({ method: 'POST', url: `/caixa/${alheio.id}/fechar`, headers: h, payload: { valorContado: 100 } });
    expect(fechar.statusCode).toBe(403);
    const log = await app.inject({ method: 'GET', url: `/caixa/${alheio.id}/log`, headers: h });
    expect(log.statusCode).toBe(403);
  });

  it('não lista produtos de outra loja', async () => {
    const seed = await seedPdv();
    const app = await getApp();
    const token = await login(seed.codigo, PIN);

    const res = await app.inject({
      method: 'GET', url: `/produtos?empresaId=${EMP_OUTRA}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(403);
  });
});

/**
 * Terceira brecha da mesma família, encontrada em 2026-09-03 e verificada
 * EXPLORANDO antes do fix — três rotas, o mesmo par de linhas:
 *
 *   if (empresaId && !autorizadoNaEmpresa(...)) return 403;   // guard condicional
 *   where: { ...(empresaId && { empresaId }) }                // filtro condicional
 *
 * Omitir `empresaId` satisfazia as duas condições: nenhum guard e nenhum escopo.
 * Pedir a loja alheia explicitamente dava 403 — **omitir era mais permissivo que
 * pedir**. `GET /clientes` chegava a devolver o CPF de clientes de outro tenant.
 *
 * O fix trocou o filtro opcional por `escopoLoja(request, empresaId)`, que sem
 * parâmetro cai nas lojas DO TOKEN e nunca em "todas".
 */
describe('PDV — omitir empresaId não pode escapar do escopo', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function semearNasDuasLojas() {
    const seed = await seedPdv();
    const p = getPrisma();
    const uuid = () => globalThis.crypto.randomUUID();
    await p.produtoPdv.create({ data: { id: uuid(), empresaId: EMP, nome: 'Produto da minha loja', categoria: 'Geral', precoVenda: 20, estoqueDisponivel: 10, ativo: true } });
    await p.produtoPdv.create({ data: { id: uuid(), empresaId: EMP_OUTRA, nome: 'PRODUTO DA LOJA ALHEIA', categoria: 'Geral', precoVenda: 777, estoqueDisponivel: 99, ativo: true } });
    await p.clientePdv.create({ data: { id: uuid(), empresaId: EMP_OUTRA, nome: 'CLIENTE ALHEIO', documento: '52998224725', telefone: '11999998888' } });
    await p.venda.create({ data: { id: uuid(), empresaId: EMP_OUTRA, operadorId: seed.operadorId, operador: 'Caixa Alheio', subtotal: 4242, total: 4242, formaPagamento: 'dinheiro', pago: true, status: 'concluida', ocorridaEm: new Date() } });
    return seed;
  }

  it('GET /produtos SEM empresaId não vaza produto de outra loja', async () => {
    const seed = await semearNasDuasLojas();
    const app = await getApp();
    const token = await login(seed.codigo, PIN);

    const res = await app.inject({ method: 'GET', url: '/produtos', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const itens = res.json().data as { empresaId: string; nome: string }[];
    expect(itens.map((i) => i.nome)).not.toContain('PRODUTO DA LOJA ALHEIA');
    expect(itens.every((i) => i.empresaId === EMP)).toBe(true);
  });

  it('GET /clientes SEM empresaId não vaza PII de outra loja', async () => {
    const seed = await semearNasDuasLojas();
    const app = await getApp();
    const token = await login(seed.codigo, PIN);

    const res = await app.inject({ method: 'GET', url: '/clientes', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const corpo = JSON.stringify(res.json());
    expect(corpo).not.toContain('CLIENTE ALHEIO');
    expect(corpo).not.toContain('52998224725'); // CPF de cliente de outro tenant
  });

  it('GET /vendas SEM empresaId não vaza venda de outra loja', async () => {
    const seed = await semearNasDuasLojas();
    const app = await getApp();
    const token = await login(seed.codigo, PIN);

    const res = await app.inject({ method: 'GET', url: '/vendas', headers: { authorization: `Bearer ${token}` } });
    expect(res.statusCode).toBe(200);
    const vendas = res.json().data as { total: number }[];
    expect(vendas.map((v) => v.total)).not.toContain(4242);
  });

  it('GET /sync/status exige autenticação', async () => {
    await seedPdv();
    const app = await getApp();
    // era a única rota de dados do server.ts sem `authenticate` — expunha a contagem
    // global de eventos pendentes (sinal de operação e de sincronia) a qualquer um.
    expect((await app.inject({ method: 'GET', url: '/sync/status' })).statusCode).toBe(401);
  });

  it('pedir a loja alheia explicitamente continua dando 403', async () => {
    const seed = await semearNasDuasLojas();
    const app = await getApp();
    const token = await login(seed.codigo, PIN);

    for (const rota of [`/produtos?empresaId=${EMP_OUTRA}`, `/clientes?empresaId=${EMP_OUTRA}`, `/vendas?empresaId=${EMP_OUTRA}`]) {
      const res = await app.inject({ method: 'GET', url: rota, headers: { authorization: `Bearer ${token}` } });
      expect(res.statusCode, rota).toBe(403);
    }
  });
});

/**
 * ADR-001 — a fronteira entre os produtos também vale para o token.
 *
 * docker-compose.prod.yml entrega o MESMO JWT_SECRET ao CRM e ao PDV, e o
 * `authenticate` do PDV só fazia `jwtVerify()`: um access token do CRM passava. O
 * `papel` do CRM ('master') é exatamente o papel de topo do RBAC do PDV, que libera
 * todas as permissões em `pode()` — o que segurava era só o `autorizadoNaEmpresa`, e
 * por acaso: o CRM manda `empresaIds` (strings) e não `empresas` ([{id,nome}]).
 */
describe('PDV — só aceita token de OperadorCaixa', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('token com formato do CRM é recusado (401), mesmo assinado com o mesmo segredo', async () => {
    await seedPdv();
    const app = await getApp();
    // payload no formato do CRM: papel de topo, empresaIds em vez de empresas
    const tokenDoCrm = app.jwt.sign({
      sub: 'usuario-crm', email: 'master@crm.test', papel: 'master',
      empresaIds: [EMP], grupoId: 'grupo-teste',
    } as unknown as Parameters<typeof app.jwt.sign>[0]);

    for (const rota of ['/produtos', '/clientes', '/vendas', '/sync/status']) {
      const res = await app.inject({ method: 'GET', url: rota, headers: { authorization: `Bearer ${tokenDoCrm}` } });
      expect(res.statusCode, rota).toBe(401);
    }
  });

  it('token legítimo de operador continua funcionando', async () => {
    const seed = await seedPdv();
    const app = await getApp();
    const token = await login(seed.codigo, PIN);
    expect((await app.inject({ method: 'GET', url: '/produtos', headers: { authorization: `Bearer ${token}` } })).statusCode).toBe(200);
  });
});
