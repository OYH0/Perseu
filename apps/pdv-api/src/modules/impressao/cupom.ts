/** Geração de cupom: estrutura (JSON, para a UI) + texto monoespaçado (base ESC/POS). */

export interface CupomItem { nome: string; quantidade: number; precoUnitario: number; subtotal: number }
export interface CupomConteudo {
  vendaId: string;
  loja: string;
  operador: string;
  dataHora: string;
  cliente?: string | null;
  itens: CupomItem[];
  subtotal: number;
  desconto: number;
  total: number;
  formaPagamento: string;
  troco?: number;
  tipoDocumento: string;
}

const L = 42; // largura típica de bobina 80mm
const fmt = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const centro = (s: string) => { const p = Math.max(0, Math.floor((L - s.length) / 2)); return ' '.repeat(p) + s; };
const linha = (c = '-') => c.repeat(L);
const kv = (esq: string, dir: string) => {
  const espaco = Math.max(1, L - esq.length - dir.length);
  return esq + ' '.repeat(espaco) + dir;
};

const ROTULO_DOC: Record<string, string> = {
  cupom_simples: 'CUPOM',
  nao_fiscal: 'CUPOM NAO FISCAL',
  pedido_interno: 'PEDIDO INTERNO',
  comprovante: 'COMPROVANTE DE PAGAMENTO',
};
const ROTULO_PAG: Record<string, string> = {
  dinheiro: 'Dinheiro', pix: 'Pix', cartao_credito: 'Cartao de credito', cartao_debito: 'Cartao de debito', fiado: 'Fiado (a prazo)',
};

/** Monta a versão texto (para impressora térmica e fallback do navegador). */
export function montarTexto(c: CupomConteudo): string {
  const out: string[] = [];
  out.push(centro(c.loja.toUpperCase()));
  out.push(centro(ROTULO_DOC[c.tipoDocumento] ?? 'CUPOM'));
  out.push(linha());
  out.push(`Venda: ${c.vendaId.slice(0, 8)}`);
  out.push(`Data:  ${c.dataHora}`);
  out.push(`Oper.: ${c.operador}`);
  if (c.cliente) out.push(`Cliente: ${c.cliente}`);
  out.push(linha());
  out.push('ITEM                 QTD x UNIT     TOTAL');
  for (const i of c.itens) {
    out.push(i.nome.slice(0, L));
    out.push(kv(`  ${i.quantidade} x ${fmt(i.precoUnitario)}`, fmt(i.subtotal)));
  }
  out.push(linha());
  out.push(kv('Subtotal', fmt(c.subtotal)));
  if (c.desconto > 0) out.push(kv('Desconto', '-' + fmt(c.desconto)));
  out.push(kv('TOTAL', 'R$ ' + fmt(c.total)));
  out.push(kv('Pagamento', ROTULO_PAG[c.formaPagamento] ?? c.formaPagamento));
  if (c.troco && c.troco > 0) out.push(kv('Troco', fmt(c.troco)));
  out.push(linha());
  out.push(centro('Obrigado pela preferencia!'));
  out.push('');
  return out.join('\n');
}
