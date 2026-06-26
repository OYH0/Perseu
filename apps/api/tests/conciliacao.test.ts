import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Conciliação bancária — importação OFX/CSV (idempotente + dedup), sugestões de
 * conciliação (valor + proximidade de data), conciliar/ignorar, isolamento
 * multiempresa e RBAC por módulo (financeiro).
 */
describe('Conciliação Bancária', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  const ofx = (extraTxn = '') => `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>341</BANKID><ACCTID>12345-6</ACCTID></BANKACCTFROM>
<BANKTRANLIST><DTSTART>20260601</DTSTART><DTEND>20260630</DTEND>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260605120000</DTPOSTED><TRNAMT>-150.00</TRNAMT><FITID>A1</FITID><MEMO>Pagamento fornecedor</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20260610120000</DTPOSTED><TRNAMT>2000.00</TRNAMT><FITID>A2</FITID><MEMO>Recebimento cliente</MEMO></STMTTRN>
${extraTxn}</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

  async function importarOFX(app: Awaited<ReturnType<typeof getApp>>, tk: string, empresaId: string, conteudo: string) {
    return app.inject({ method: 'POST', url: '/financeiro/conciliacao/importar', headers: { authorization: `Bearer ${tk}` }, payload: { empresaId, origem: 'ofx', conteudo, nomeArquivo: 'extrato.ofx' } });
  }

  it('importa OFX, cria a conta automaticamente e idempotência por arquivo', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);

    const r1 = await importarOFX(app, tk, seed.empresa.id, ofx());
    expect(r1.statusCode).toBe(201);
    expect(r1.json()).toMatchObject({ criadas: 2, duplicadas: 0, total: 2 });

    // conta criada a partir do BANKID/ACCTID
    const contas = await app.inject({ method: 'GET', url: `/financeiro/conciliacao/contas?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${tk}` } });
    expect(contas.json()).toHaveLength(1);

    // reimportar o MESMO arquivo → jaImportado, nada criado
    const r2 = await importarOFX(app, tk, seed.empresa.id, ofx());
    expect(r2.json()).toMatchObject({ jaImportado: true, criadas: 0 });

    // ainda só 2 transações e 1 conta (não duplicou conta)
    expect((await getPrisma().transacaoBancaria.count({ where: { empresaId: seed.empresa.id } }))).toBe(2);
    expect((await getPrisma().contaBancaria.count({ where: { empresaId: seed.empresa.id } }))).toBe(1);
  });

  it('dedup por transação: arquivo diferente com FITIDs repetidos só insere os novos', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    await importarOFX(app, tk, seed.empresa.id, ofx());

    const extra = '<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260615120000</DTPOSTED><TRNAMT>-99.00</TRNAMT><FITID>A3</FITID><MEMO>Tarifa</MEMO></STMTTRN>';
    const r = await importarOFX(app, tk, seed.empresa.id, ofx(extra));
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ criadas: 1, duplicadas: 2 }); // A1/A2 já existiam, A3 novo
    expect((await getPrisma().transacaoBancaria.count({ where: { empresaId: seed.empresa.id } }))).toBe(3);
  });

  it('sugere conciliação por valor + data e permite conciliar', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    // despesa paga casa o débito de -150; receita recebida casa o crédito de +2000
    await p.despesa.create({ data: { empresaId: seed.empresa.id, descricao: 'Fornecedor X', categoria: 'Insumos', dataVencimento: new Date('2026-06-05'), valor: 150, status: 'Pago', dataPagamento: new Date('2026-06-05') } });
    await p.receita.create({ data: { empresaId: seed.empresa.id, descricao: 'Cliente Y', categoria: 'Vendas', data: new Date('2026-06-10'), valor: 2000, status: 'Recebida', dataRecebimento: new Date('2026-06-10') } });
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    await importarOFX(app, tk, seed.empresa.id, ofx());

    const lista = await app.inject({ method: 'GET', url: `/financeiro/conciliacao/transacoes?empresaId=${seed.empresa.id}&status=pendente`, headers: { authorization: `Bearer ${tk}` } });
    const body = lista.json();
    expect(body.resumo.pendentes).toBe(2);
    const debito = body.transacoes.find((t: { tipo: string }) => t.tipo === 'debito');
    expect(debito.sugestoes.length).toBeGreaterThanOrEqual(1);
    expect(debito.sugestoes[0]).toMatchObject({ vinculoTipo: 'despesa', valorExato: true });

    // conciliar o débito com a despesa sugerida
    const sug = debito.sugestoes[0];
    const conc = await app.inject({ method: 'POST', url: `/financeiro/conciliacao/transacoes/${debito.id}/conciliar`, headers: { authorization: `Bearer ${tk}` }, payload: { vinculoTipo: sug.vinculoTipo, vinculoId: sug.vinculoId } });
    expect(conc.statusCode).toBe(200);

    const lista2 = await app.inject({ method: 'GET', url: `/financeiro/conciliacao/transacoes?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${tk}` } });
    expect(lista2.json().resumo.conciliadas).toBe(1);
  });

  it('não concilia o mesmo lançamento com duas transações (409)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const desp = await p.despesa.create({ data: { empresaId: seed.empresa.id, descricao: 'Fornecedor X', categoria: 'Insumos', dataVencimento: new Date('2026-06-05'), valor: 150, status: 'Pago', dataPagamento: new Date('2026-06-05') } });
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    await importarOFX(app, tk, seed.empresa.id, ofx('<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260606120000</DTPOSTED><TRNAMT>-150.00</TRNAMT><FITID>A9</FITID><MEMO>Outro debito 150</MEMO></STMTTRN>'));

    const lista = (await app.inject({ method: 'GET', url: `/financeiro/conciliacao/transacoes?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${tk}` } })).json();
    const debitos = lista.transacoes.filter((t: { tipo: string }) => t.tipo === 'debito');
    const c1 = await app.inject({ method: 'POST', url: `/financeiro/conciliacao/transacoes/${debitos[0].id}/conciliar`, headers: { authorization: `Bearer ${tk}` }, payload: { vinculoTipo: 'despesa', vinculoId: desp.id } });
    expect(c1.statusCode).toBe(200);
    const c2 = await app.inject({ method: 'POST', url: `/financeiro/conciliacao/transacoes/${debitos[1].id}/conciliar`, headers: { authorization: `Bearer ${tk}` }, payload: { vinculoTipo: 'despesa', vinculoId: desp.id } });
    expect(c2.statusCode).toBe(409);
  });

  it('ignorar e desfazer mudam o status', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    await importarOFX(app, tk, seed.empresa.id, ofx());
    const lista = (await app.inject({ method: 'GET', url: `/financeiro/conciliacao/transacoes?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${tk}` } })).json();
    const id = lista.transacoes[0].id;
    expect((await app.inject({ method: 'POST', url: `/financeiro/conciliacao/transacoes/${id}/ignorar`, headers: { authorization: `Bearer ${tk}` } })).statusCode).toBe(200);
    expect((await getPrisma().transacaoBancaria.findUnique({ where: { id } }))!.status).toBe('ignorada');
    await app.inject({ method: 'POST', url: `/financeiro/conciliacao/transacoes/${id}/desfazer`, headers: { authorization: `Bearer ${tk}` } });
    expect((await getPrisma().transacaoBancaria.findUnique({ where: { id } }))!.status).toBe('pendente');
  });

  it('importa CSV com mapeamento de colunas', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const conta = await p.contaBancaria.create({ data: { empresaId: seed.empresa.id, nome: 'Conta CSV' } });
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const csv = 'Data;Historico;Valor\n05/06/2026;Pagamento;-150,00\n10/06/2026;Venda;2.000,00';
    const r = await app.inject({ method: 'POST', url: '/financeiro/conciliacao/importar', headers: { authorization: `Bearer ${tk}` }, payload: { empresaId: seed.empresa.id, contaBancariaId: conta.id, origem: 'csv', conteudo: csv, mapeamento: { data: 'Data', descricao: 'Historico', valor: 'Valor' } } });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ criadas: 2 });
  });

  it('isola por empresa e bloqueia conciliar lançamento de outra empresa', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const tk = await login(seed.master.email, seed.master.senha); // master cobre A e B
    await importarOFX(app, tk, seed.empresa.id, ofx());
    // transação da empresa A não aparece ao listar a empresa B
    const listaB = (await app.inject({ method: 'GET', url: `/financeiro/conciliacao/transacoes?empresaId=${seed.empresaB.id}`, headers: { authorization: `Bearer ${tk}` } })).json();
    expect(listaB.resumo.total).toBe(0);

    // despesa da empresa B não pode conciliar transação da empresa A
    const despB = await getPrisma().despesa.create({ data: { empresaId: seed.empresaB.id, descricao: 'X', categoria: 'Insumos', dataVencimento: new Date('2026-06-05'), valor: 150, status: 'Pago', dataPagamento: new Date('2026-06-05') } });
    const listaA = (await app.inject({ method: 'GET', url: `/financeiro/conciliacao/transacoes?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${tk}` } })).json();
    const txA = listaA.transacoes.find((t: { tipo: string }) => t.tipo === 'debito');
    const conc = await app.inject({ method: 'POST', url: `/financeiro/conciliacao/transacoes/${txA.id}/conciliar`, headers: { authorization: `Bearer ${tk}` }, payload: { vinculoTipo: 'despesa', vinculoId: despB.id } });
    expect(conc.statusCode).toBe(404);
  });

  it('staff sem permissão de financeiro é bloqueado (RBAC)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const tk = await login(seed.staff.email, seed.staff.senha);
    const res = await app.inject({ method: 'GET', url: `/financeiro/conciliacao/transacoes?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${tk}` } });
    expect(res.statusCode).toBe(403);
  });

  // OFX com um único crédito (PIX +100) para os cenários de auto-conciliação.
  const ofxPix = (valor = '100.00', fitid = 'P1') => `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>260</BANKID><ACCTID>PIX-1</ACCTID></BANKACCTFROM>
<BANKTRANLIST><DTSTART>20260601</DTSTART><DTEND>20260630</DTEND>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20260610120000</DTPOSTED><TRNAMT>${valor}</TRNAMT><FITID>${fitid}</FITID><MEMO>PIX recebido</MEMO></STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

  it('AUTO: match inequívoco → preview prevê (sem gravar), execução concilia, e é reversível', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const Hh = { authorization: `Bearer ${tk}` };
    await p.receita.create({ data: { empresaId: seed.empresa.id, descricao: 'Cliente PIX', categoria: 'Vendas', data: new Date('2026-06-10'), valor: 100, status: 'Recebida', dataRecebimento: new Date('2026-06-10') } });
    await importarOFX(app, tk, seed.empresa.id, ofxPix());

    // preview: prevê 1 conciliável e NÃO grava
    const prev = (await app.inject({ method: 'POST', url: '/financeiro/conciliacao/auto/preview', headers: Hh, payload: { empresaId: seed.empresa.id } })).json();
    expect(prev).toMatchObject({ conciliaveis: 1, ambiguas: 0, semMatch: 0 });
    expect(await p.transacaoBancaria.count({ where: { empresaId: seed.empresa.id, status: 'conciliada' } })).toBe(0);

    // executa: concilia o caso inequívoco (previstas == executadas, nada ignorado)
    const exec = (await app.inject({ method: 'POST', url: '/financeiro/conciliacao/auto', headers: Hh, payload: { empresaId: seed.empresa.id } })).json();
    expect(exec).toMatchObject({ previstas: 1, executadas: 1, ignoradas: 0, ambiguas: 0, semMatch: 0 });
    const tx = await p.transacaoBancaria.findFirst({ where: { empresaId: seed.empresa.id, tipo: 'credito' } });
    expect(tx!.status).toBe('conciliada');
    expect(tx!.vinculoTipo).toBe('receita');
    expect(tx!.vinculoId).toBeTruthy();

    // reversível pelo /desfazer que já existia
    await app.inject({ method: 'POST', url: `/financeiro/conciliacao/transacoes/${tx!.id}/desfazer`, headers: Hh });
    expect((await p.transacaoBancaria.findUnique({ where: { id: tx!.id } }))!.status).toBe('pendente');
  });

  it('AUTO: 2 receitas idênticas → 0 conciliadas, 1 ambígua (impede falso positivo financeiro)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const Hh = { authorization: `Bearer ${tk}` };
    // duas receitas de 100,00 no mesmo dia: o sistema NÃO pode escolher sozinho
    await p.receita.create({ data: { empresaId: seed.empresa.id, descricao: 'Cliente A', categoria: 'Vendas', data: new Date('2026-06-10'), valor: 100, status: 'Recebida', dataRecebimento: new Date('2026-06-10') } });
    await p.receita.create({ data: { empresaId: seed.empresa.id, descricao: 'Cliente B', categoria: 'Vendas', data: new Date('2026-06-10'), valor: 100, status: 'Recebida', dataRecebimento: new Date('2026-06-10') } });
    await importarOFX(app, tk, seed.empresa.id, ofxPix());

    const prev = (await app.inject({ method: 'POST', url: '/financeiro/conciliacao/auto/preview', headers: Hh, payload: { empresaId: seed.empresa.id } })).json();
    expect(prev).toMatchObject({ conciliaveis: 0, ambiguas: 1 });

    const exec = (await app.inject({ method: 'POST', url: '/financeiro/conciliacao/auto', headers: Hh, payload: { empresaId: seed.empresa.id } })).json();
    expect(exec).toMatchObject({ previstas: 0, executadas: 0, ambiguas: 1 });
    expect(await p.transacaoBancaria.count({ where: { empresaId: seed.empresa.id, status: 'conciliada' } })).toBe(0);
  });
});
