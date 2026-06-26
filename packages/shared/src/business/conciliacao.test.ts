import { describe, it, expect } from 'vitest';
import {
  normalizarValorMonetario, parseDataOFX, parseDataFlexivel, parseOFX, parseCSV,
  chaveDedupe, sugerirConciliacao, ehConciliacaoAutomatica, planejarConciliacaoAutomatica,
  type LancamentoCandidato, type TransacaoAuto,
} from './conciliacao';

describe('normalizarValorMonetario', () => {
  it('formato BR (vírgula decimal, ponto milhar)', () => {
    expect(normalizarValorMonetario('1.234,56')).toBe(1234.56);
    expect(normalizarValorMonetario('50,00')).toBe(50);
    expect(normalizarValorMonetario('-50,00')).toBe(-50);
  });
  it('formato US (ponto decimal)', () => {
    expect(normalizarValorMonetario('1234.56')).toBe(1234.56);
    expect(normalizarValorMonetario('-50.00')).toBe(-50);
  });
  it('parênteses = negativo; R$ e espaços ignorados', () => {
    expect(normalizarValorMonetario('(50,00)')).toBe(-50);
    expect(normalizarValorMonetario('R$ 1.000,00')).toBe(1000);
  });
  it('vazio/ inválido → NaN', () => {
    expect(Number.isNaN(normalizarValorMonetario(''))).toBe(true);
    expect(Number.isNaN(normalizarValorMonetario('abc'))).toBe(true);
  });
});

describe('datas', () => {
  it('OFX YYYYMMDDHHMMSS', () => {
    const d = parseDataOFX('20260615120000[-03:EST]')!;
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(5); // junho
    expect(d.getDate()).toBe(15);
  });
  it('flexível dd/mm/yyyy e ISO', () => {
    expect(parseDataFlexivel('15/06/2026')!.getDate()).toBe(15);
    expect(parseDataFlexivel('2026-06-15')!.getMonth()).toBe(5);
    expect(parseDataFlexivel('lixo')).toBeNull();
  });
});

const OFX = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS>
<BANKACCTFROM><BANKID>341</BANKID><ACCTID>12345-6</ACCTID></BANKACCTFROM>
<BANKTRANLIST><DTSTART>20260601</DTSTART><DTEND>20260630</DTEND>
<STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20260605120000</DTPOSTED><TRNAMT>-150.00</TRNAMT><FITID>A1</FITID><MEMO>Pagamento fornecedor</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20260610120000</DTPOSTED><TRNAMT>2000.00</TRNAMT><FITID>A2</FITID><MEMO>Recebimento cliente</MEMO></STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

describe('parseOFX', () => {
  it('extrai conta, período e transações com sinal', () => {
    const e = parseOFX(OFX);
    expect(e.bankId).toBe('341');
    expect(e.acctId).toBe('12345-6');
    expect(e.periodoInicio?.getMonth()).toBe(5);
    expect(e.transacoes).toHaveLength(2);
    const [t1, t2] = e.transacoes;
    expect(t1).toMatchObject({ valor: -150, tipo: 'debito', descricao: 'Pagamento fornecedor', fitid: 'A1' });
    expect(t2).toMatchObject({ valor: 2000, tipo: 'credito', fitid: 'A2' });
  });
});

describe('parseCSV', () => {
  it('coluna de valor assinado, delimitador ; e decimal vírgula', () => {
    const csv = 'Data;Historico;Valor\n05/06/2026;Pagamento fornecedor;-150,00\n10/06/2026;Recebimento;2.000,00';
    const ts = parseCSV(csv, { data: 'Data', descricao: 'Historico', valor: 'Valor' });
    expect(ts).toHaveLength(2);
    expect(ts[0]).toMatchObject({ valor: -150, tipo: 'debito' });
    expect(ts[1]).toMatchObject({ valor: 2000, tipo: 'credito' });
  });
  it('colunas separadas de entrada/saída', () => {
    const csv = 'data,desc,entrada,saida\n05/06/2026,Conta de luz,,150.00\n10/06/2026,Venda,2000.00,';
    const ts = parseCSV(csv, { data: 'data', descricao: 'desc', valor: '', valorEntrada: 'entrada', valorSaida: 'saida' });
    expect(ts[0]).toMatchObject({ valor: -150, tipo: 'debito' });
    expect(ts[1]).toMatchObject({ valor: 2000, tipo: 'credito' });
  });
  it('linhas inválidas/zeradas são puladas', () => {
    const csv = 'Data;Hist;Valor\nlixo;x;abc\n10/06/2026;ok;100,00';
    expect(parseCSV(csv, { data: 'Data', descricao: 'Hist', valor: 'Valor' })).toHaveLength(1);
  });
});

describe('chaveDedupe', () => {
  it('usa FITID quando presente', () => {
    expect(chaveDedupe({ data: new Date(), valor: -1, tipo: 'debito', descricao: 'x', fitid: 'Z9' })).toBe('fitid:Z9');
  });
  it('sem FITID → hash estável de data|valor|descrição', () => {
    const t = { data: new Date(2026, 5, 5, 12), valor: -150, tipo: 'debito' as const, descricao: 'Pag  Fornecedor' };
    expect(chaveDedupe(t)).toBe(chaveDedupe({ ...t }));
    expect(chaveDedupe(t)).toContain('-150.00');
  });
});

describe('sugerirConciliacao', () => {
  const base = (over: Partial<LancamentoCandidato>): LancamentoCandidato => ({
    id: 'c1', tipo: 'despesa', data: new Date(2026, 5, 5, 12), valor: 150, descricao: 'X', ...over,
  });

  it('débito casa com despesa de valor exato e data próxima (score alto, automático)', () => {
    const tx = { data: new Date(2026, 5, 5, 12), valor: -150, tipo: 'debito' as const };
    const s = sugerirConciliacao(tx, [base({})]);
    expect(s).toHaveLength(1);
    expect(s[0]!.valorExato).toBe(true);
    expect(s[0]!.score).toBeGreaterThanOrEqual(0.95);
    expect(ehConciliacaoAutomatica(s[0]!)).toBe(true);
  });

  it('ignora candidato do lado errado (crédito não casa com despesa)', () => {
    const tx = { data: new Date(2026, 5, 5, 12), valor: 150, tipo: 'credito' as const };
    expect(sugerirConciliacao(tx, [base({ tipo: 'despesa' })])).toHaveLength(0);
  });

  it('crédito casa com recebimento', () => {
    const tx = { data: new Date(2026, 5, 10, 12), valor: 2000, tipo: 'credito' as const };
    const s = sugerirConciliacao(tx, [base({ id: 'r1', tipo: 'recebimento', valor: 2000, data: new Date(2026, 5, 10, 12) })]);
    expect(s).toHaveLength(1);
    expect(s[0]!.candidato.id).toBe('r1');
  });

  it('ordena por score: valor exato + data exata vence valor exato distante', () => {
    const tx = { data: new Date(2026, 5, 10, 12), valor: -150, tipo: 'debito' as const };
    const perto = base({ id: 'perto', data: new Date(2026, 5, 10, 12) });
    const longe = base({ id: 'longe', data: new Date(2026, 5, 2, 12) });
    const s = sugerirConciliacao(tx, [longe, perto]);
    expect(s[0]!.candidato.id).toBe('perto');
  });

  it('valor muito diferente não gera sugestão', () => {
    const tx = { data: new Date(2026, 5, 5, 12), valor: -150, tipo: 'debito' as const };
    expect(sugerirConciliacao(tx, [base({ valor: 9999 })])).toHaveLength(0);
  });

  it('data muito distante (>15d) com valor exato não é automática', () => {
    const tx = { data: new Date(2026, 5, 25, 12), valor: -150, tipo: 'debito' as const };
    const s = sugerirConciliacao(tx, [base({ data: new Date(2026, 5, 1, 12) })]);
    if (s.length) expect(ehConciliacaoAutomatica(s[0]!)).toBe(false);
  });
});

describe('planejarConciliacaoAutomatica — seguro decide, dúvida fica pro humano', () => {
  const cand = (over: Partial<LancamentoCandidato>): LancamentoCandidato => ({
    id: 'c1', tipo: 'receita', data: new Date(2026, 5, 10, 12), valor: 100, descricao: 'PIX cliente', ...over,
  });
  const tx = (over: Partial<TransacaoAuto>): TransacaoAuto => ({
    id: 't1', data: new Date(2026, 5, 10, 12), valor: 100, tipo: 'credito', ...over,
  });

  it('match inequívoco (1 candidato exato) → conciliável com vínculo', () => {
    const plano = planejarConciliacaoAutomatica([tx({})], [cand({ id: 'r1' })]);
    expect(plano).toMatchObject({ conciliaveis: 1, ambiguas: 0, semMatch: 0 });
    expect(plano.itens[0]).toMatchObject({ transacaoId: 't1', resultado: 'conciliavel' });
    expect(plano.itens[0]!.vinculo).toMatchObject({ tipo: 'receita', id: 'r1', valor: 100 });
  });

  it('AMBIGUIDADE: 2 lançamentos exatos para a mesma transação → 0 conciliadas, 1 ambígua (anti falso-positivo)', () => {
    const plano = planejarConciliacaoAutomatica([tx({})], [cand({ id: 'r1' }), cand({ id: 'r2' })]);
    expect(plano).toMatchObject({ conciliaveis: 0, ambiguas: 1, semMatch: 0 });
    expect(plano.itens[0]!.vinculo).toBeNull();
  });

  it('CONTENÇÃO: 2 transações idênticas disputando 1 lançamento → 1 conciliada + 1 semMatch (consumo guloso)', () => {
    const plano = planejarConciliacaoAutomatica(
      [tx({ id: 't1' }), tx({ id: 't2' })],
      [cand({ id: 'r1' })],
    );
    expect(plano).toMatchObject({ conciliaveis: 1, semMatch: 1, ambiguas: 0 });
    // determinístico: t1 (ordem por id) leva o candidato; t2 fica sem
    const porId = Object.fromEntries(plano.itens.map((i) => [i.transacaoId, i.resultado]));
    expect(porId).toEqual({ t1: 'conciliavel', t2: 'semMatch' });
  });

  it('valor divergente → semMatch (não força)', () => {
    const plano = planejarConciliacaoAutomatica([tx({})], [cand({ id: 'r1', valor: 137.5 })]);
    expect(plano).toMatchObject({ conciliaveis: 0, ambiguas: 0, semMatch: 1 });
  });

  it('lado errado (crédito × despesa) → semMatch', () => {
    const plano = planejarConciliacaoAutomatica([tx({})], [cand({ id: 'd1', tipo: 'despesa' })]);
    expect(plano).toMatchObject({ conciliaveis: 0, semMatch: 1 });
  });

  it('data fora da janela de auto (>3d) → semMatch mesmo com valor exato', () => {
    const plano = planejarConciliacaoAutomatica([tx({})], [cand({ id: 'r1', data: new Date(2026, 5, 20, 12) })]);
    expect(plano.conciliaveis).toBe(0);
    expect(plano.semMatch).toBe(1);
  });
});
