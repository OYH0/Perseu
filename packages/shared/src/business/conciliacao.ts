/**
 * Conciliação bancária — lógica pura, testável.
 *
 * Cobre: (1) parse de extrato OFX (Open Financial Exchange, padrão dos bancos BR)
 * e CSV genérico com mapeamento de colunas; (2) normalização de valores/datas;
 * (3) chave de deduplicação; (4) motor de sugestão de conciliação (casa transação
 * bancária × lançamento financeiro por valor + proximidade de data).
 *
 * Convenção de sinal: `valor` da transação é ASSINADO — positivo = crédito
 * (entrada), negativo = débito (saída).
 */

export type TipoTransacao = 'credito' | 'debito';

export interface TransacaoParseada {
  data: Date;
  valor: number; // assinado: + crédito, − débito
  tipo: TipoTransacao;
  descricao: string;
  documento?: string | undefined;
  fitid?: string | undefined; // identificador único do banco (OFX) — dedup forte
}

export interface ExtratoParseado {
  bankId?: string | undefined;
  acctId?: string | undefined;
  periodoInicio?: Date | undefined;
  periodoFim?: Date | undefined;
  transacoes: TransacaoParseada[];
}

/** Normaliza string monetária BR/US ("1.234,56", "1234.56", "-50,00") → number. */
export function normalizarValorMonetario(bruto: string): number {
  let s = (bruto ?? '').trim().replace(/\s/g, '').replace(/R\$/gi, '');
  if (!s) return NaN;
  const negativo = /^-/.test(s) || /^\(.*\)$/.test(s); // "(50,00)" = negativo
  s = s.replace(/[()]/g, '').replace(/^-/, '');
  const temVirgula = s.includes(',');
  const temPonto = s.includes('.');
  if (temVirgula && temPonto) {
    // o ÚLTIMO separador é o decimal; o outro é milhar
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (temVirgula) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  if (Number.isNaN(n)) return NaN;
  return negativo ? -n : n;
}

/** Data OFX "YYYYMMDD[HHMMSS][.xxx][tz]" → Date (usa a parte de data, local). */
export function parseDataOFX(bruto: string): Date | null {
  const m = (bruto ?? '').trim().match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m) return null;
  const [, y, mo, d] = m;
  const dt = new Date(Number(y), Number(mo) - 1, Number(d), 12, 0, 0); // meio-dia evita DST
  return Number.isNaN(dt.getTime()) ? null : dt;
}

/** Data em formatos comuns de CSV: dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd. */
export function parseDataFlexivel(bruto: string): Date | null {
  const s = (bruto ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); // ISO
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/); // dd/mm/yyyy
  if (m) {
    const ano = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
    return new Date(ano, Number(m[2]) - 1, Number(m[1]), 12);
  }
  return null;
}

function tag(bloco: string, nome: string): string | undefined {
  // OFX SGML: <TAG>valor  (sem fechamento) ou <TAG>valor</TAG>
  const re = new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i');
  const v = bloco.match(re)?.[1];
  return v === undefined ? undefined : v.trim();
}

/** Parser de OFX (SGML/XML). Tolerante a tags sem fechamento (formato clássico). */
export function parseOFX(texto: string): ExtratoParseado {
  const conteudo = texto ?? '';
  const bankId = tag(conteudo, 'BANKID');
  const acctId = tag(conteudo, 'ACCTID');
  const periodoInicio = parseDataOFX(tag(conteudo, 'DTSTART') ?? '') ?? undefined;
  const periodoFim = parseDataOFX(tag(conteudo, 'DTEND') ?? '') ?? undefined;

  const transacoes: TransacaoParseada[] = [];
  const blocos = conteudo.match(/<STMTTRN>[\s\S]*?(?=<STMTTRN>|<\/BANKTRANLIST>|$)/gi) ?? [];
  for (const b of blocos) {
    const valor = normalizarValorMonetario(tag(b, 'TRNAMT') ?? '');
    const data = parseDataOFX(tag(b, 'DTPOSTED') ?? '');
    if (Number.isNaN(valor) || !data) continue;
    const memo = tag(b, 'MEMO') ?? tag(b, 'NAME') ?? '';
    transacoes.push({
      data,
      valor,
      tipo: valor >= 0 ? 'credito' : 'debito',
      descricao: memo.trim() || '(sem descrição)',
      documento: tag(b, 'CHECKNUM') ?? tag(b, 'REFNUM'),
      fitid: tag(b, 'FITID'),
    });
  }
  return { bankId, acctId, periodoInicio, periodoFim, transacoes };
}

export interface MapeamentoCSV {
  data: string; // nome da coluna de data
  valor: string; // coluna de valor (assinado) — OU use valorEntrada/valorSaida
  descricao: string;
  documento?: string;
  valorEntrada?: string; // colunas separadas de crédito/débito (alguns bancos)
  valorSaida?: string;
}

/** Detecta delimitador (`;` ou `,` ou tab) pela 1ª linha. */
function detectarDelimitador(linha: string): string {
  const cands = [';', ',', '\t'];
  let melhor = ',';
  let max = -1;
  for (const c of cands) {
    const n = linha.split(c).length;
    if (n > max) { max = n; melhor = c; }
  }
  return melhor;
}

function parseLinhaCSV(linha: string, delim: string): string[] {
  const out: string[] = [];
  let cur = '';
  let aspas = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (ch === '"') {
      if (aspas && linha[i + 1] === '"') { cur += '"'; i++; }
      else aspas = !aspas;
    } else if (ch === delim && !aspas) {
      out.push(cur); cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

/** Parser de CSV genérico com mapeamento de colunas por nome de cabeçalho. */
export function parseCSV(texto: string, mapa: MapeamentoCSV): TransacaoParseada[] {
  const linhas = (texto ?? '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (linhas.length < 2) return [];
  const cabecalho = linhas[0] ?? '';
  const delim = detectarDelimitador(cabecalho);
  const header = parseLinhaCSV(cabecalho, delim).map((h) => h.toLowerCase());
  const idx = (nome?: string) => (nome ? header.indexOf(nome.toLowerCase()) : -1);

  const iData = idx(mapa.data);
  const iDesc = idx(mapa.descricao);
  const iValor = idx(mapa.valor);
  const iEntrada = idx(mapa.valorEntrada);
  const iSaida = idx(mapa.valorSaida);
  const iDoc = idx(mapa.documento);

  const transacoes: TransacaoParseada[] = [];
  for (let i = 1; i < linhas.length; i++) {
    const cols = parseLinhaCSV(linhas[i] ?? '', delim);
    const data = iData >= 0 ? parseDataFlexivel(cols[iData] ?? '') : null;
    if (!data) continue;

    let valor: number;
    if (iEntrada >= 0 || iSaida >= 0) {
      const ent = iEntrada >= 0 ? normalizarValorMonetario(cols[iEntrada] ?? '') : 0;
      const sai = iSaida >= 0 ? normalizarValorMonetario(cols[iSaida] ?? '') : 0;
      valor = (Number.isNaN(ent) ? 0 : ent) - Math.abs(Number.isNaN(sai) ? 0 : sai);
    } else {
      valor = normalizarValorMonetario(cols[iValor] ?? '');
    }
    if (Number.isNaN(valor) || valor === 0) continue;

    transacoes.push({
      data,
      valor,
      tipo: valor >= 0 ? 'credito' : 'debito',
      descricao: (iDesc >= 0 ? cols[iDesc] : '')?.trim() || '(sem descrição)',
      documento: iDoc >= 0 ? cols[iDoc]?.trim() || undefined : undefined,
    });
  }
  return transacoes;
}

/** Chave de dedupe: FITID quando houver; senão hash estável de data|valor|descrição. */
export function chaveDedupe(t: TransacaoParseada): string {
  if (t.fitid && t.fitid.trim()) return `fitid:${t.fitid.trim()}`;
  const dia = t.data.toISOString().slice(0, 10);
  const norm = t.descricao.toLowerCase().replace(/\s+/g, ' ').trim();
  return `h:${dia}|${t.valor.toFixed(2)}|${norm}`;
}

// ── Motor de sugestão de conciliação ──

export interface LancamentoCandidato {
  id: string;
  tipo: 'despesa' | 'receita' | 'pagamento' | 'recebimento';
  data: Date; // data efetiva (pagamento/recebimento) ou vencimento
  valor: number; // sempre positivo (magnitude do lançamento)
  descricao: string;
}

export interface SugestaoConciliacao {
  candidato: LancamentoCandidato;
  score: number; // 0..1
  diffDias: number;
  valorExato: boolean;
}

const MS_DIA = 86_400_000;
function diffEmDias(a: Date, b: Date): number {
  return Math.round(Math.abs(a.getTime() - b.getTime()) / MS_DIA);
}

/**
 * Pontua candidatos para uma transação. Só considera candidatos do lado correto
 * (débito ↔ despesa/pagamento; crédito ↔ receita/recebimento). Valor exato pesa
 * 0.6; proximidade de data até 0.4. Retorna ordenado por score desc.
 */
export function sugerirConciliacao(
  transacao: { data: Date; valor: number; tipo: TipoTransacao },
  candidatos: LancamentoCandidato[],
): SugestaoConciliacao[] {
  const ladoDebito = transacao.tipo === 'debito';
  const magnitude = Math.abs(transacao.valor);

  const sugestoes: SugestaoConciliacao[] = [];
  for (const c of candidatos) {
    const ehSaida = c.tipo === 'despesa' || c.tipo === 'pagamento';
    if (ladoDebito !== ehSaida) continue; // lado errado

    const diff = Math.abs(c.valor - magnitude);
    const valorExato = diff < 0.005;
    const proxValor = magnitude === 0 ? 0 : Math.max(0, 1 - diff / magnitude);
    const scoreValor = valorExato ? 0.6 : 0.6 * Math.max(0, proxValor - 0.5) * 2; // só conta se >50% próximo
    // Conciliação é guiada por valor: sem proximidade de valor, não sugere
    // (a data sozinha não basta — dois lançamentos no mesmo dia não se conciliam).
    if (scoreValor <= 0) continue;

    const dd = diffEmDias(transacao.data, c.data);
    const scoreData = dd === 0 ? 0.4 : dd <= 1 ? 0.34 : dd <= 3 ? 0.26 : dd <= 7 ? 0.14 : dd <= 15 ? 0.05 : 0;

    const score = Math.round((scoreValor + scoreData) * 100) / 100;
    if (score <= 0) continue;
    sugestoes.push({ candidato: c, score, diffDias: dd, valorExato });
  }
  return sugestoes.sort((a, b) => b.score - a.score || a.diffDias - b.diffDias);
}

/** Confiança alta = sugestão automática (valor exato + data próxima). */
export function ehConciliacaoAutomatica(s: SugestaoConciliacao): boolean {
  return s.valorExato && s.diffDias <= 3 && s.score >= 0.85;
}

// ── Plano de auto-conciliação (preview = execução, sem efeito colateral) ──

export type ResultadoAuto = 'conciliavel' | 'ambigua' | 'semMatch';

export interface TransacaoAuto {
  id: string;
  data: Date;
  valor: number; // assinado
  tipo: TipoTransacao;
}

export interface ItemPlanoAuto {
  transacaoId: string;
  resultado: ResultadoAuto;
  // preenchido só quando 'conciliavel' (o lançamento que será vinculado)
  vinculo: {
    tipo: LancamentoCandidato['tipo'];
    id: string;
    descricao: string;
    valor: number;
    data: Date;
    score: number;
    diffDias: number;
  } | null;
}

export interface PlanoAuto {
  itens: ItemPlanoAuto[];
  conciliaveis: number;
  ambiguas: number;
  semMatch: number;
}

/**
 * Decide, para um conjunto de transações pendentes, quais podem ser conciliadas
 * AUTOMÁTICAMENTE (seguro → sistema decide) e quais ficam para o humano (dúvida).
 *
 * Regra de segurança (estrita): só concilia quando existe EXATAMENTE UMA sugestão
 * que passa `ehConciliacaoAutomatica` (valor exato + data ≤3d + score ≥0.85). Duas
 * ou mais sugestões seguras → 'ambigua'. Nenhuma → 'semMatch'.
 *
 * Alocação GULOSA com consumo: um lançamento conciliado sai do pool, então duas
 * transações idênticas disputando um único lançamento resultam em 1 conciliável +
 * 1 semMatch (nunca dois vínculos para o mesmo lançamento → zero falso positivo).
 * Processa em ordem determinística (data, depois id) para preview == execução.
 */
export function planejarConciliacaoAutomatica(
  transacoes: TransacaoAuto[],
  candidatos: LancamentoCandidato[],
): PlanoAuto {
  const usados = new Set<string>();
  const chave = (c: { tipo: string; id: string }) => `${c.tipo}:${c.id}`;
  const ordenadas = [...transacoes].sort(
    (a, b) => a.data.getTime() - b.data.getTime() || a.id.localeCompare(b.id),
  );

  const itens: ItemPlanoAuto[] = [];
  for (const t of ordenadas) {
    const disponiveis = candidatos.filter((c) => !usados.has(chave(c)));
    const seguras = sugerirConciliacao(t, disponiveis).filter(ehConciliacaoAutomatica);

    if (seguras.length === 1) {
      const s = seguras[0]!;
      usados.add(chave(s.candidato));
      itens.push({
        transacaoId: t.id,
        resultado: 'conciliavel',
        vinculo: {
          tipo: s.candidato.tipo, id: s.candidato.id, descricao: s.candidato.descricao,
          valor: s.candidato.valor, data: s.candidato.data, score: s.score, diffDias: s.diffDias,
        },
      });
    } else {
      itens.push({ transacaoId: t.id, resultado: seguras.length >= 2 ? 'ambigua' : 'semMatch', vinculo: null });
    }
  }

  return {
    itens,
    conciliaveis: itens.filter((i) => i.resultado === 'conciliavel').length,
    ambiguas: itens.filter((i) => i.resultado === 'ambigua').length,
    semMatch: itens.filter((i) => i.resultado === 'semMatch').length,
  };
}
