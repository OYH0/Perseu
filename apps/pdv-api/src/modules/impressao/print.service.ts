/**
 * Subsistema de impressão do PDV (Print Service).
 *
 * Camada que isola COMO se imprime do FLUXO da venda. Hoje suporta:
 *  - 'browser'      → o pdv-web imprime via window.print() (universal: Windows, tablet…)
 *  - 'esc_pos_tcp'  → o pdv-api envia ESC/POS por TCP/IP à impressora térmica (rede)
 * Futuro (apps nativos): esc_pos_usb / esc_pos_bluetooth seguem o mesmo contrato.
 *
 * Toda impressão registra status (impresso | erro | nao_impresso) para auditoria e
 * permite reimpressão (papel acabou / falhou).
 */
import net from 'node:net';
import { prisma } from '../../db/prisma.js';
import { montarTexto, type CupomConteudo } from './cupom.js';
import { paraLista } from '../../db/lista.js';

/* ESC/POS */
const ESC_INIT = '\x1B\x40';        // inicializa
const ESC_CUT = '\x1D\x56\x00';     // corte total
const FEED = '\n\n\n';

/** Envia o texto a uma impressora ESC/POS na rede (TCP). Resolve/rejeita com timeout. */
export function imprimirTcp(ip: string, porta: number, texto: string, vias = 1): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    const timer = setTimeout(() => { socket.destroy(); reject(new Error('Impressora não respondeu (timeout).')); }, 4000);
    socket.connect(porta, ip, () => {
      let payload = '';
      for (let i = 0; i < Math.max(1, vias); i++) payload += ESC_INIT + texto + FEED + ESC_CUT;
      socket.write(Buffer.from(payload, 'latin1'), () => { clearTimeout(timer); socket.end(); resolve(); });
    });
    socket.on('error', (e) => { clearTimeout(timer); reject(e); });
  });
}

export interface ResultadoImpressao {
  cupomId: string;
  status: string;            // pendente | impresso | erro | nao_impresso
  imprimirNavegador: boolean; // o pdv-web deve chamar window.print()?
  modo: string;              // auto | perguntar | nao
  conteudo: CupomConteudo;
  texto: string;
  vias: number;
}

const num = (d: unknown) => Number(d as never);

/** Carrega a venda e monta o conteúdo do cupom. */
async function conteudoDaVenda(vendaId: string): Promise<CupomConteudo> {
  const venda = await prisma.venda.findUnique({ where: { id: vendaId }, include: { itens: true } });
  if (!venda) throw new Error('Venda não encontrada');
  const loja = await prisma.empresaPdv.findUnique({ where: { id: venda.empresaId } });
  const cliente = venda.clienteId ? await prisma.clientePdv.findUnique({ where: { id: venda.clienteId } }) : null;
  return {
    vendaId: venda.id,
    loja: loja?.nome ?? 'Loja',
    operador: venda.operador,
    dataHora: new Date(venda.ocorridaEm).toLocaleString('pt-BR'),
    cliente: cliente?.nome ?? null,
    itens: venda.itens.map((i) => ({ nome: i.produtoNome, quantidade: num(i.quantidade), precoUnitario: num(i.precoUnitario), subtotal: num(i.subtotal) })),
    subtotal: num(venda.subtotal),
    desconto: num(venda.desconto),
    total: num(venda.total),
    formaPagamento: venda.formaPagamento,
    tipoDocumento: 'cupom_simples',
  };
}

/** Impressora padrão ativa de uma loja (ou null se não configurada). */
function impressoraPadrao(empresaId: string) {
  return prisma.impressora.findFirst({ where: { empresaId, ativa: true }, orderBy: [{ padrao: 'desc' }, { criadoEm: 'asc' }] });
}

/**
 * Gera o cupom da venda e decide impressão conforme a config da loja + forma de
 * pagamento. Para impressora TCP, imprime aqui. Para navegador, devolve flag p/ o web.
 */
export async function gerarCupomPosVenda(vendaId: string, formaPagamento: string, troco = 0): Promise<ResultadoImpressao> {
  const venda = await prisma.venda.findUnique({ where: { id: vendaId }, select: { empresaId: true } });
  if (!venda) throw new Error('Venda não encontrada');
  const empresaId = venda.empresaId;

  const conteudo = await conteudoDaVenda(vendaId);
  if (troco > 0) conteudo.troco = troco;
  const imp = await impressoraPadrao(empresaId);
  if (imp) conteudo.tipoDocumento = imp.tipoDocumento;
  const texto = montarTexto(conteudo);

  const modo = imp?.modoImpressao ?? 'perguntar'; // sem impressora → pergunta (mostra botão)
  // paraLista: no SQLite este campo é texto separado por vírgula, não array —
  // comparar com `includes` na string daria falso positivo (ver db/lista.ts).
  const autoForma = imp ? paraLista(imp.formasAutoImprimir).includes(formaPagamento) : false;
  const deveImprimir = modo === 'auto' && autoForma;
  const vias = imp?.vias ?? 1;

  let status: string = modo === 'nao' ? 'nao_impresso' : 'pendente';
  let imprimirNavegador = false;
  let erro: string | null = null;

  if (deveImprimir) {
    if (imp?.tipo === 'esc_pos_tcp' && imp.ip) {
      try { await imprimirTcp(imp.ip, imp.porta ?? 9100, texto, vias); status = 'impresso'; }
      catch (e) { status = 'erro'; erro = (e as Error).message.slice(0, 200); }
    } else {
      imprimirNavegador = true; // browser: o pdv-web imprime e confirma
      status = 'pendente';
    }
  }

  const cupom = await prisma.cupom.create({
    data: {
      vendaId, empresaId,
      impressoraId: imp?.id ?? null, tipoDocumento: conteudo.tipoDocumento,
      conteudo: conteudo as unknown as object, texto, status, erro, vias,
      impressoEm: status === 'impresso' ? new Date() : null,
    },
  });

  return { cupomId: cupom.id, status, imprimirNavegador, modo, conteudo, texto, vias };
}

/** Reimpressão (papel acabou / falhou). Reusa o último cupom da venda. */
export async function reimprimir(vendaId: string): Promise<ResultadoImpressao> {
  const cupom = await prisma.cupom.findFirst({ where: { vendaId }, orderBy: { criadoEm: 'desc' } });
  const conteudo = await conteudoDaVenda(vendaId);
  const empresaId = (await prisma.venda.findUnique({ where: { id: vendaId }, select: { empresaId: true } }))!.empresaId;
  const imp = await impressoraPadrao(empresaId);
  if (imp) conteudo.tipoDocumento = imp.tipoDocumento;
  const texto = montarTexto(conteudo);
  const vias = imp?.vias ?? 1;

  let status = 'pendente';
  let imprimirNavegador = false;
  if (imp?.tipo === 'esc_pos_tcp' && imp.ip) {
    try { await imprimirTcp(imp.ip, imp.porta ?? 9100, texto, vias); status = 'impresso'; }
    catch (e) { status = 'erro'; void e; }
  } else {
    imprimirNavegador = true;
  }

  if (cupom) await prisma.cupom.update({ where: { id: cupom.id }, data: { reimpressoes: { increment: 1 }, status, impressoEm: status === 'impresso' ? new Date() : cupom.impressoEm } });

  return { cupomId: cupom?.id ?? '', status, imprimirNavegador, modo: imp?.modoImpressao ?? 'perguntar', conteudo, texto, vias };
}
