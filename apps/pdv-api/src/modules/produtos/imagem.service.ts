/**
 * Baixa a foto do produto do CRM e guarda os BYTES no banco do PDV.
 *
 * POR QUE NÃO BASTA REPLICAR A URL
 * A primeira versão replicava só o caminho (`/uploads/...`) e o front montava a
 * URL apontando para o CRM. Isso nunca funcionou de verdade e não podia
 * funcionar: no modo local (ADR-020) o caixa pode não alcançar o CRM, e mesmo
 * online o endereço do CRM não é conhecido pelo front do PDV. Guardando os bytes
 * aqui, a imagem é servida pelo MESMO servidor que o PDV já usa — some a
 * configuração extra e a foto sobrevive à queda da rede.
 *
 * QUANDO BAIXA
 * No momento em que o evento `produto.upsert` chega, que é por definição um
 * momento COM conexão (o evento veio pelo barramento). Se a busca falhar, o
 * produto é gravado assim mesmo, sem foto: imagem é auxílio de reconhecimento,
 * nunca requisito para vender.
 *
 * SÓ QUANDO MUDA
 * Compara com a `imagemUrl` já gravada. O nome do arquivo no CRM leva carimbo de
 * tempo, então trocar a foto muda o caminho — e é isso que dispara o download
 * novo. Sem essa comparação, todo evento de produto (inclusive os disparados por
 * cada venda, para reconciliar estoque) rebaixaria a mesma imagem.
 */
import { prisma } from '../../db/prisma.js';

const LIMITE_BYTES = 2 * 1024 * 1024;
const TEMPO_LIMITE = 8000;

/** Base HTTP do CRM. Sem ela o PDV simplesmente não busca foto — e segue vendendo. */
function baseCrm(): string | null {
  const u = process.env['CRM_URL'];
  return u ? u.replace(/\/$/, '') : null;
}

export interface FotoBaixada {
  /**
   * `Uint8Array` e não `Buffer`: o tipo `Bytes` do Prisma é
   * `Uint8Array<ArrayBuffer>`, e o `Buffer` do Node é `Uint8Array<ArrayBufferLike>`
   * — o TypeScript recusa a atribuição. Converter aqui, na fronteira, evita o
   * cast espalhado por quem usa.
   */
  imagem: Uint8Array<ArrayBuffer>;
  imagemTipo: string;
}

export async function baixarFotoSeMudou(urlNova: string | null | undefined, urlAtual: string | null): Promise<FotoBaixada | null> {
  if (!urlNova || urlNova === urlAtual) return null;
  const base = baseCrm();
  if (!base) return null;

  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TEMPO_LIMITE);
  try {
    // `base + urlNova` com urlNova vindo do evento (z.string().nullish(), sem restrição):
    // "@evil.com/x" produziria "http://crm:3001@evil.com/x", que resolve para evil.com —
    // o prefixo vira userinfo. Resolvemos relativo à base e exigimos a MESMA origem.
    const alvo = new URL(urlNova, base);
    if (alvo.origin !== new URL(base).origin) return null;
    const res = await fetch(alvo, { signal: ctrl.signal });
    if (!res.ok) return null;

    const tipo = (res.headers.get('content-type') ?? '').split(';')[0]!.trim();
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(tipo)) return null;

    const bytes: Uint8Array<ArrayBuffer> = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > LIMITE_BYTES) return null;
    return { imagem: bytes, imagemTipo: tipo };
  } catch {
    // Sem rede ou CRM fora: o produto entra sem foto e tenta de novo no próximo
    // evento. Nunca derruba a replicação por causa de uma imagem.
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Bytes da foto de um produto, para servir no caixa. */
export async function fotoDoProduto(id: string): Promise<FotoBaixada | null> {
  const p = await prisma.produtoPdv.findUnique({ where: { id }, select: { imagem: true, imagemTipo: true } });
  if (!p?.imagem || !p.imagemTipo) return null;
  const copia: Uint8Array<ArrayBuffer> = new Uint8Array(p.imagem.byteLength);
  copia.set(p.imagem);
  return { imagem: copia, imagemTipo: p.imagemTipo };
}
