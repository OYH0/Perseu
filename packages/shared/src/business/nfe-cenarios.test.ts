import { describe, it, expect } from 'vitest';
import { parseNFeXml, conferirParcelas } from './nfe-xml';

/**
 * Cenários de regressão do parser de NF-e — fixtures ANONIMIZADAS (CNPJ/nomes/chaves
 * fictícios), preservando a ESTRUTURA dos XMLs reais que auditamos:
 *  - desconto por item (vDesc) → bruto − desconto == vNF  [bug encontrado na NF real]
 *  - múltiplos itens / múltiplas unidades
 *  - parcelamento: à vista (sem cobr), 1 parcela, 30/60/90
 *  - regimes tributários: Simples (CSOSN/ICMSSN500), ICMS60 (ST), ICMS90
 *  - tolerância a namespace com prefixo (nfe:)
 * Nenhum dado real de fornecedor entra no repositório.
 */

// Helper: monta um XML de NF-e mínimo, porém estruturalmente fiel.
function nfe(opts: {
  chave?: string;
  prefixo?: string; // ex.: 'nfe:'
  nNF?: string;
  itens: string; // blocos <det> já montados
  vNF: string;
  vDesc?: string;
  cobr?: string; // bloco <cobr> opcional
}): string {
  const p = opts.prefixo ?? '';
  const chave = opts.chave ?? '35260611222333000181550010000123451000123456';
  const vDescTot = opts.vDesc ? `<${p}vDesc>${opts.vDesc}</${p}vDesc>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<${p}nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00"><${p}NFe><${p}infNFe Id="NFe${chave}" versao="4.00">
<${p}ide><${p}nNF>${opts.nNF ?? '1001'}</${p}nNF><${p}serie>1</${p}serie><${p}dhEmi>2026-02-10T09:00:00-03:00</${p}dhEmi></${p}ide>
<${p}emit><${p}CNPJ>11.222.333/0001-81</${p}CNPJ><${p}xNome>FORNECEDOR ALFA LTDA</${p}xNome></${p}emit>
${opts.itens}
<${p}total><${p}ICMSTot><${p}vProd>0.00</${p}vProd>${vDescTot}<${p}vNF>${opts.vNF}</${p}vNF></${p}ICMSTot></${p}total>
${opts.cobr ?? ''}
</${p}infNFe></${p}NFe></${p}nfeProc>`;
}

function item(o: { cProd: string; xProd: string; ncm?: string; uCom?: string; qCom: string; vUn: string; vProd: string; vDesc?: string; imposto?: string; gtin?: string }): string {
  return `<det><prod><cProd>${o.cProd}</cProd><cEAN>${o.gtin ?? 'SEM GTIN'}</cEAN><xProd>${o.xProd}</xProd>` +
    `<NCM>${o.ncm ?? '20041000'}</NCM><uCom>${o.uCom ?? 'UN'}</uCom><qCom>${o.qCom}</qCom>` +
    `<vUnCom>${o.vUn}</vUnCom><vProd>${o.vProd}</vProd>${o.vDesc ? `<vDesc>${o.vDesc}</vDesc>` : ''}</prod>` +
    `<imposto>${o.imposto ?? '<ICMS><ICMSSN500><CSOSN>500</CSOSN><orig>0</orig></ICMSSN500></ICMS>'}</imposto></det>`;
}

describe('NF-e — cenário: desconto por item (regressão do bug real)', () => {
  const xml = nfe({
    nNF: '18960',
    itens: item({ cProd: '2398', xProd: 'GAS CAPSULA SIFAO (C/10)', ncm: '27111300', uCom: 'UN', qCom: '1.0000', vUn: '51.50', vProd: '51.50', vDesc: '1.50', gtin: '5999007605316', imposto: '<ICMS><ICMS90><CST>90</CST><orig>0</orig><vBC>50.00</vBC><vICMS>10.00</vICMS></ICMS90></ICMS>' }),
    vNF: '50.00',
    vDesc: '1.50',
  });
  it('captura desconto e fecha bruto − desconto == total', () => {
    const d = parseNFeXml(xml)!;
    expect(d.valorBruto).toBe(51.5);
    expect(d.desconto).toBe(1.5);
    expect(d.valorTotal).toBe(50);
    expect(d.valorBruto! - d.desconto!).toBe(d.valorTotal); // reconcilia
    expect(d.itens[0]).toMatchObject({ valorTotal: 51.5, desconto: 1.5, valorLiquido: 50 });
    expect(d.itens[0]!.gtin).toBe('5999007605316');
  });
});

describe('NF-e — cenário: múltiplos itens e múltiplas unidades', () => {
  const xml = nfe({
    itens:
      item({ cProd: 'A1', xProd: 'PICANHA', ncm: '02013000', uCom: 'KG', qCom: '2.5', vUn: '40.00', vProd: '100.00' }) +
      item({ cProd: 'A2', xProd: 'CARVAO', uCom: 'SC', qCom: '3', vUn: '20.00', vProd: '60.00' }) +
      item({ cProd: 'A3', xProd: 'GUARDANAPO', uCom: 'CX', qCom: '1', vUn: '15.00', vProd: '15.00' }),
    vNF: '175.00',
  });
  it('lê 3 itens, unidades distintas e sem desconto', () => {
    const d = parseNFeXml(xml)!;
    expect(d.itens).toHaveLength(3);
    expect(d.itens.map((i) => i.unidade)).toEqual(['KG', 'SC', 'CX']);
    expect(d.desconto).toBeNull();
    expect(d.valorBruto).toBe(175);
    expect(d.valorTotal).toBe(175);
  });
});

describe('NF-e — cenário: parcelamento (cobr/dup)', () => {
  it('à vista: sem bloco cobr → 0 parcelas', () => {
    const xml = nfe({ itens: item({ cProd: 'X', xProd: 'ITEM', qCom: '1', vUn: '90.00', vProd: '90.00' }), vNF: '90.00' });
    expect(parseNFeXml(xml)!.parcelas).toHaveLength(0);
  });

  it('1 parcela (30 dias)', () => {
    const cobr = '<cobr><dup><nDup>001</nDup><dVenc>2026-03-12</dVenc><vDup>90.00</vDup></dup></cobr>';
    const xml = nfe({ itens: item({ cProd: 'X', xProd: 'ITEM', qCom: '1', vUn: '90.00', vProd: '90.00' }), vNF: '90.00', cobr });
    const p = parseNFeXml(xml)!.parcelas;
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ numero: '001', vencimento: '2026-03-12', valor: 90 });
  });

  it('30/60/90: 3 parcelas, soma == total, vencimentos em ordem', () => {
    const cobr = '<cobr>' +
      '<dup><nDup>001</nDup><dVenc>2026-03-12</dVenc><vDup>300.00</vDup></dup>' +
      '<dup><nDup>002</nDup><dVenc>2026-04-11</dVenc><vDup>300.00</vDup></dup>' +
      '<dup><nDup>003</nDup><dVenc>2026-05-11</dVenc><vDup>300.00</vDup></dup>' +
      '</cobr>';
    const xml = nfe({ itens: item({ cProd: 'X', xProd: 'ITEM', qCom: '3', vUn: '300.00', vProd: '900.00' }), vNF: '900.00', cobr });
    const d = parseNFeXml(xml)!;
    expect(d.parcelas).toHaveLength(3);
    expect(d.parcelas.reduce((s, x) => s + x.valor, 0)).toBe(d.valorTotal); // 900 == vNF
    expect(d.parcelas.map((x) => x.vencimento)).toEqual(['2026-03-12', '2026-04-11', '2026-05-11']);
  });
});

describe('NF-e — reconciliação Σ duplicatas × vNF (conferirParcelas)', () => {
  it('3x que fecha com a nota → confere', () => {
    const cobr = '<cobr>' +
      '<dup><nDup>001</nDup><dVenc>2026-03-12</dVenc><vDup>300.00</vDup></dup>' +
      '<dup><nDup>002</nDup><dVenc>2026-04-11</dVenc><vDup>300.00</vDup></dup>' +
      '<dup><nDup>003</nDup><dVenc>2026-05-11</dVenc><vDup>300.00</vDup></dup>' +
      '</cobr>';
    const d = parseNFeXml(nfe({ itens: item({ cProd: 'X', xProd: 'ITEM', qCom: '3', vUn: '300.00', vProd: '900.00' }), vNF: '900.00', cobr }))!;
    const c = conferirParcelas(d.parcelas, d.valorTotal);
    expect(c).toMatchObject({ ok: true, aplicavel: true, soma: 900, diferenca: 0 });
  });

  it('DUPLICATA FALTANDO: 2 de 3 dups (Σ 600 ≠ vNF 900) → NÃO confere e acusa a diferença', () => {
    // emissor mandou 3 parcelas de 300, mas o XML chegou com só 2 <dup> (perda/erro).
    const cobr = '<cobr>' +
      '<dup><nDup>001</nDup><dVenc>2026-03-12</dVenc><vDup>300.00</vDup></dup>' +
      '<dup><nDup>002</nDup><dVenc>2026-04-11</dVenc><vDup>300.00</vDup></dup>' +
      '</cobr>';
    const d = parseNFeXml(nfe({ itens: item({ cProd: 'X', xProd: 'ITEM', qCom: '3', vUn: '300.00', vProd: '900.00' }), vNF: '900.00', cobr }))!;
    expect(d.parcelas).toHaveLength(2);
    const c = conferirParcelas(d.parcelas, d.valorTotal);
    expect(c.ok).toBe(false);
    expect(c.aplicavel).toBe(true);
    expect(c.soma).toBe(600);
    expect(c.diferenca).toBe(-300); // faltam 300
  });

  it('à vista (sem cobr) → não aplicável, não acusa nada', () => {
    const d = parseNFeXml(nfe({ itens: item({ cProd: 'X', xProd: 'ITEM', qCom: '1', vUn: '90.00', vProd: '90.00' }), vNF: '90.00' }))!;
    const c = conferirParcelas(d.parcelas, d.valorTotal);
    expect(c).toMatchObject({ ok: true, aplicavel: false });
  });

  it('absorve arredondamento de rateio do emissor (100,00 / 3 = 33,33+33,33+33,34)', () => {
    const cobr = '<cobr>' +
      '<dup><nDup>001</nDup><dVenc>2026-03-12</dVenc><vDup>33.33</vDup></dup>' +
      '<dup><nDup>002</nDup><dVenc>2026-04-11</dVenc><vDup>33.33</vDup></dup>' +
      '<dup><nDup>003</nDup><dVenc>2026-05-11</dVenc><vDup>33.34</vDup></dup>' +
      '</cobr>';
    const d = parseNFeXml(nfe({ itens: item({ cProd: 'X', xProd: 'ITEM', qCom: '1', vUn: '100.00', vProd: '100.00' }), vNF: '100.00', cobr }))!;
    const c = conferirParcelas(d.parcelas, d.valorTotal);
    expect(c).toMatchObject({ ok: true, aplicavel: true, soma: 100 });
  });
});

describe('NF-e — robustez: regimes tributários e namespace', () => {
  it('Simples (ICMSSN500/CSOSN) — caso BIFE ANCHO real anonimizado', () => {
    const itens = ['0.84', '0.91', '0.808', '0.778', '0.804']
      .map((q, i) => item({ cProd: '282', xProd: 'BIFE ANCHO REGIONAL', ncm: '02013000', uCom: 'KG', qCom: q, vUn: '40.99', vProd: [34.43, 37.30, 33.12, 31.89, 32.96][i]!.toFixed(2) }))
      .join('');
    const d = parseNFeXml(nfe({ nNF: '1249', itens, vNF: '169.70' }))!;
    expect(d.itens).toHaveLength(5);
    expect(d.valorTotal).toBe(169.7);
    expect(d.valorBruto).toBe(169.7);
  });

  it('ICMS60 (ST) não atrapalha a extração de produtos', () => {
    const xml = nfe({ itens: item({ cProd: 'B', xProd: 'COPO DESCARTAVEL', ncm: '39232110', uCom: 'PCT', qCom: '1', vUn: '4.50', vProd: '4.50', imposto: '<ICMS><ICMS60><CST>60</CST><orig>0</orig></ICMS60></ICMS>' }), vNF: '4.50' });
    expect(parseNFeXml(xml)!.itens[0]).toMatchObject({ descricao: 'COPO DESCARTAVEL', valorTotal: 4.5 });
  });

  it('tolera namespace com prefixo nfe:', () => {
    const xml = nfe({ prefixo: 'nfe:', itens: item({ cProd: 'C', xProd: 'ITEM PREFIXADO', qCom: '1', vUn: '10.00', vProd: '10.00' }), vNF: '10.00' });
    const d = parseNFeXml(xml)!;
    expect(d.emitenteNome).toBe('FORNECEDOR ALFA LTDA');
    expect(d.emitenteCnpj).toBe('11222333000181'); // máscara removida
    expect(d.valorTotal).toBe(10);
  });
});
