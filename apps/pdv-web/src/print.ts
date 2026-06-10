/**
 * Camada de impressão do PDV-web (browser do Print Service).
 * Imprime o cupom (texto monoespaçado) num iframe oculto com layout de bobina 80mm,
 * sem recarregar a página. Funciona em qualquer SO/dispositivo com navegador.
 */
import { api, type ComprovanteCaixa, type CupomResultado } from './api';

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function imprimirCupomNavegador(texto: string): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    Object.assign(iframe.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' });
    document.body.appendChild(iframe);
    const w = iframe.contentWindow!;
    const doc = w.document;
    doc.open();
    doc.write(`<!doctype html><html><head><meta charset="utf-8"><style>
      @page { size: 80mm auto; margin: 4mm; }
      html, body { margin: 0; padding: 0; }
      pre { font-family: 'Courier New', monospace; font-size: 12px; line-height: 1.35; white-space: pre-wrap; word-break: break-word; margin: 0; }
    </style></head><body><pre>${esc(texto)}</pre></body></html>`);
    doc.close();

    let pronto = false;
    const fim = () => { if (pronto) return; pronto = true; setTimeout(() => iframe.remove(), 400); resolve(); };
    w.onafterprint = fim;
    setTimeout(() => {
      try { w.focus(); w.print(); } catch { /* bloqueado: segue */ }
      setTimeout(fim, 1500); // fallback se onafterprint não disparar
    }, 150);
  });
}

/* ───────── Comprovante de fechamento de caixa (impressão) ───────── */
const L = 42;
const real = (n: number) => 'R$ ' + n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const centroC = (s: string) => { const p = Math.max(0, Math.floor((L - s.length) / 2)); return ' '.repeat(p) + s; };
const linhaC = () => '-'.repeat(L);
const kvC = (e: string, d: string) => e + ' '.repeat(Math.max(1, L - e.length - d.length)) + d;

export function comprovanteCaixaTexto(c: ComprovanteCaixa, lojaNome: string): string {
  const sinal = c.diferenca > 0 ? '+' : '';
  const out = [
    centroC(lojaNome.toUpperCase()),
    centroC('FECHAMENTO DE CAIXA'),
    linhaC(),
    `Caixa: CX-${c.caixaId.slice(0, 4).toUpperCase()}`,
    `Operador: ${c.operador}`,
    `Fechado: ${new Date(c.fechadoEm).toLocaleString('pt-BR')}`,
    linhaC(),
    kvC('Abertura (fundo)', real(c.abertura)),
    'VENDAS',
    kvC('  Dinheiro', real(c.vendas.dinheiro)),
    kvC('  Pix', real(c.vendas.pix)),
    kvC('  Cartao', real(c.vendas.cartao)),
    kvC('  Fiado', real(c.vendas.fiado)),
    kvC(`  Total (${c.vendas.quantidade})`, real(c.vendas.total)),
    kvC('Suprimentos', real(c.suprimentos)),
    kvC('Sangrias', '-' + real(c.sangrias)),
    linhaC(),
    kvC('Esperado (gaveta)', real(c.esperado)),
    kvC('Contado', real(c.contado)),
    kvC('DIFERENCA', sinal + real(c.diferenca)),
  ];
  if (c.justificativa) out.push('Justificativa: ' + c.justificativa);
  if (c.supervisor) out.push('Autorizado por: ' + c.supervisor);
  out.push(linhaC(), '');
  return out.join('\n');
}

export function imprimirComprovanteCaixa(c: ComprovanteCaixa, lojaNome: string): Promise<void> {
  return imprimirCupomNavegador(comprovanteCaixaTexto(c, lojaNome));
}

/** Executa o resultado de impressão: navegador imprime + confirma; rede já imprimiu no servidor. */
export async function executarImpressao(res: CupomResultado | null, vendaId: string): Promise<string> {
  if (!res) return 'Cupom não gerado.';
  if (res.imprimirNavegador && res.texto) {
    try { await imprimirCupomNavegador(res.texto); await api.confirmarCupom(vendaId, true).catch(() => undefined); return 'Cupom enviado para impressão.'; }
    catch { await api.confirmarCupom(vendaId, false).catch(() => undefined); return 'Falha na impressão — use Reimprimir.'; }
  }
  if (res.status === 'impresso') return 'Cupom impresso.';
  if (res.status === 'erro') return 'Erro na impressora — use Reimprimir.';
  if (res.status === 'nao_impresso') return 'Impressão desativada para esta loja.';
  return 'Cupom registrado.';
}
