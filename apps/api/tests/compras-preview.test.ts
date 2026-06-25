import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Sprint 9.2 — Preview de XML antes de gravar. Critério: o preview ANALISA e NÃO
 * grava; a gravação só acontece no confirm (/documentos/xml). Cobre NF simples,
 * com desconto, parcelada e derivada de cupom.
 */
describe('Compras — preview XML (sem gravar)', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  const H = (tk: string) => ({ authorization: `Bearer ${tk}` });

  function nfe(o: { chave?: string; itens: string; vNF: string; vDesc?: string; cobr?: string; cupom?: boolean }): string {
    const chave = o.chave ?? '35260611222333000181550010000123451000123456';
    const vDesc = o.vDesc ? `<vDesc>${o.vDesc}</vDesc>` : '';
    const nfref = o.cupom ? '<NFref><refNFe>35250611222333000181592300729061328415865011</refNFe></NFref>' : '';
    const pag = o.cupom ? '<pag><detPag><tPag>90</tPag><vPag>0.00</vPag></detPag></pag>' : '<pag><detPag><tPag>01</tPag><vPag>' + o.vNF + '</vPag></detPag></pag>';
    return `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><NFe><infNFe Id="NFe${chave}" versao="4.00">
<ide><nNF>1001</nNF><serie>1</serie>${nfref}<dhEmi>2026-02-10T09:00:00-03:00</dhEmi></ide>
<emit><CNPJ>11.222.333/0001-81</CNPJ><xNome>FORNECEDOR ALFA LTDA</xNome></emit>
${o.itens}${pag}
<total><ICMSTot>${vDesc}<vFrete>0.00</vFrete><vOutro>0.00</vOutro><vNF>${o.vNF}</vNF></ICMSTot></total>
${o.cobr ?? ''}</infNFe></NFe></nfeProc>`;
  }
  const item = (o: { xProd: string; qCom: string; vUn: string; vProd: string; vDesc?: string; gtin?: string }) =>
    `<det><prod><cProd>X1</cProd><cEAN>${o.gtin ?? 'SEM GTIN'}</cEAN><xProd>${o.xProd}</xProd><NCM>20041000</NCM><uCom>UN</uCom>` +
    `<qCom>${o.qCom}</qCom><vUnCom>${o.vUn}</vUnCom><vProd>${o.vProd}</vProd>${o.vDesc ? `<vDesc>${o.vDesc}</vDesc>` : ''}</prod>` +
    `<imposto><ICMS><ICMSSN500><CSOSN>500</CSOSN><orig>0</orig></ICMSSN500></ICMS></imposto></det>`;

  async function preview(empresaId: string, tk: string, xml: string) {
    const app = await getApp();
    return app.inject({ method: 'POST', url: '/compras/documentos/xml-preview', headers: H(tk), payload: { empresaId, xml } });
  }

  it('NF simples: retorna análise e NÃO grava DocumentoCompra', async () => {
    const seed = await seedSimples();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const xml = nfe({ itens: item({ xProd: 'PICANHA', qCom: '2', vUn: '50.00', vProd: '100.00' }), vNF: '100.00' });

    const res = await preview(seed.empresa.id, tk, xml);
    expect(res.statusCode).toBe(200);
    const b = res.json();
    expect(b.financeiro.valorLiquido).toBe(100);
    expect(b.itens).toHaveLength(1);
    expect(b.fornecedor.cadastrado).toBe(false);
    expect(b.itens[0].jaCadastrado).toBe(false);
    // CRITÉRIO: nada gravado
    expect(await getPrisma().documentoCompra.count({ where: { empresaId: seed.empresa.id } })).toBe(0);
  });

  it('NF com desconto: bruto/desconto/líquido corretos no preview', async () => {
    const seed = await seedSimples();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const xml = nfe({ itens: item({ xProd: 'GAS', qCom: '1', vUn: '51.50', vProd: '51.50', vDesc: '1.50' }), vNF: '50.00', vDesc: '1.50' });
    const b = (await preview(seed.empresa.id, tk, xml)).json();
    expect(b.financeiro).toMatchObject({ valorBruto: 51.5, desconto: 1.5, valorLiquido: 50 });
    expect(await getPrisma().documentoCompra.count()).toBe(0);
  });

  it('NF parcelada: pagamento.aVista=false e 3 parcelas', async () => {
    const seed = await seedSimples();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const cobr = '<cobr>' +
      '<dup><nDup>001</nDup><dVenc>2026-03-12</dVenc><vDup>300.00</vDup></dup>' +
      '<dup><nDup>002</nDup><dVenc>2026-04-11</dVenc><vDup>300.00</vDup></dup>' +
      '<dup><nDup>003</nDup><dVenc>2026-05-11</dVenc><vDup>300.00</vDup></dup></cobr>';
    const xml = nfe({ itens: item({ xProd: 'CAIXA', qCom: '3', vUn: '300.00', vProd: '900.00' }), vNF: '900.00', cobr });
    const b = (await preview(seed.empresa.id, tk, xml)).json();
    expect(b.pagamento.aVista).toBe(false);
    expect(b.pagamento.parcelas).toHaveLength(3);
    // Σ duplicatas (900) == vNF (900) → confere, sem aviso de divergência
    expect(b.pagamento.conferem).toBe(true);
    expect(b.avisos.some((a: string) => /Parcelas somam/i.test(a))).toBe(false);
  });

  it('NF parcelada com duplicata faltando: Σ parcelas ≠ vNF → aviso e conferem=false', async () => {
    const seed = await seedSimples();
    const tk = await login(seed.admin.email, seed.admin.senha);
    // emissor diz 900 (vNF), mas só vieram 2 dups de 300 = 600
    const cobr = '<cobr>' +
      '<dup><nDup>001</nDup><dVenc>2026-03-12</dVenc><vDup>300.00</vDup></dup>' +
      '<dup><nDup>002</nDup><dVenc>2026-04-11</dVenc><vDup>300.00</vDup></dup></cobr>';
    const xml = nfe({ itens: item({ xProd: 'CAIXA', qCom: '3', vUn: '300.00', vProd: '900.00' }), vNF: '900.00', cobr });
    const b = (await preview(seed.empresa.id, tk, xml)).json();
    expect(b.pagamento.conferem).toBe(false);
    expect(b.pagamento.somaParcelas).toBe(600);
    expect(b.avisos.some((a: string) => /Parcelas somam.*confira as duplicatas/i.test(a))).toBe(true);
    expect(await getPrisma().documentoCompra.count()).toBe(0); // segue sem gravar
  });

  it('NF derivada de cupom: gera aviso específico', async () => {
    const seed = await seedSimples();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const xml = nfe({ itens: item({ xProd: 'BATATA', qCom: '1', vUn: '90.00', vProd: '90.00' }), vNF: '90.00', cupom: true });
    const b = (await preview(seed.empresa.id, tk, xml)).json();
    expect(b.avisos.some((a: string) => /cupom fiscal/i.test(a))).toBe(true);
  });

  it('confirma após preview: aí sim grava 1 DocumentoCompra', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const tk = await login(seed.admin.email, seed.admin.senha);
    const xml = nfe({ itens: item({ xProd: 'PICANHA', qCom: '2', vUn: '50.00', vProd: '100.00' }), vNF: '100.00' });
    const app = await getApp();

    // preview não grava
    await preview(seed.empresa.id, tk, xml);
    expect(await p.documentoCompra.count({ where: { empresaId: seed.empresa.id } })).toBe(0);
    // confirma grava
    const conf = await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: H(tk), payload: { empresaId: seed.empresa.id, xml } });
    expect(conf.statusCode).toBe(201);
    expect(await p.documentoCompra.count({ where: { empresaId: seed.empresa.id } })).toBe(1);
  });

  it('produto já cadastrado é reconhecido (jaCadastrado=true)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    await p.itemEstoque.create({ data: { empresaId: seed.empresa.id, tipoEstoque: 't', nome: 'Picanha', categoria: 'Carnes', quantidadeAtual: 0, quantidadeMinima: 1, custoUnitario: 0, gtin: '7891234567895' } });
    const tk = await login(seed.admin.email, seed.admin.senha);
    const xml = nfe({ itens: item({ xProd: 'PICANHA BOV RESF', qCom: '2', vUn: '50.00', vProd: '100.00', gtin: '7891234567895' }), vNF: '100.00' });
    const b = (await preview(seed.empresa.id, tk, xml)).json();
    expect(b.itens[0].jaCadastrado).toBe(true); // casou por GTIN
  });
});
