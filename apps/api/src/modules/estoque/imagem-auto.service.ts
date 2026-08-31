/**
 * Busca AUTOMÁTICA da foto do produto — sem nenhuma ação do lojista.
 *
 * ── Por que isso vale a pena ──
 * O produto normalmente entra pelo motor de Compras (ADR-016): o XML da nota do
 * fornecedor traz o `cEAN`, e o item nasce com `gtin` preenchido
 * (`compras.service.ts`). Ou seja, o lojista já faz o que precisava fazer —
 * receber a nota — e a foto pode aparecer sozinha depois disso. Nenhum
 * procedimento novo para ele.
 *
 * ── Por que SÓ pelo código de barras ──
 * Esta rotina jamais usa a busca por nome. Por nome o resultado é aproximado, e
 * aplicar sozinho significa pôr a foto ERRADA num produto que o operador vai
 * tocar no caixa — ele não tem como perceber. Automático só se pode fazer o que
 * é exato. Por nome continua existindo, manual e com confirmação visual.
 *
 * ── As três proteções, e o que cada uma evita ──
 * 1. `imagemBuscadaEm` é carimbado SEMPRE, inclusive quando não acha nada. Sem
 *    isso, um eletrônico (fora dos catálogos de alimentos) seria consultado a
 *    cada rodada, para sempre.
 * 2. Lote pequeno e pausa entre consultas: os catálogos abertos são gratuitos e
 *    mantidos por uma comunidade. Varrer um estoque inteiro de uma vez é abusar
 *    de infraestrutura de terceiros que nos atende de graça.
 * 3. Nunca sobrescreve foto existente — inclusive uma enviada à mão. A escolha
 *    de quem cadastrou vale mais que a do robô.
 */
import { prisma } from '../../db/prisma.js';
import { publicarProdutoUpsert, produtoDeItem } from '../../eventos/publisher.js';
import { buscarPorGtin, baixarImagem } from './imagem-busca.service.js';
import { UPLOADS_DIR } from '../../plugins/uploads.js';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Quantos itens por rodada. Pequeno de propósito — ver proteção 2. */
const LOTE = 12;
/** Pausa entre consultas ao catálogo aberto. */
const PAUSA_MS = 700;
/** Só tenta de novo depois disso — catálogo pode ter ganhado o produto. */
const REPETIR_APOS_DIAS = 45;

export interface ResultadoAuto {
  tentados: number;
  encontrados: number;
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function buscarImagensAutomaticamente(agora = new Date()): Promise<ResultadoAuto> {
  if (process.env['IMAGEM_AUTO'] === 'off') return { tentados: 0, encontrados: 0 };

  const limite = new Date(agora.getTime() - REPETIR_APOS_DIAS * 24 * 60 * 60 * 1000);

  const candidatos = await prisma.itemEstoque.findMany({
    where: {
      deletedAt: null,
      imagemUrl: null,          // proteção 3: nunca sobrescreve
      gtin: { not: null },      // só o caminho exato
      OR: [{ imagemBuscadaEm: null }, { imagemBuscadaEm: { lt: limite } }],
    },
    orderBy: { createdAt: 'desc' }, // produto recém-cadastrado primeiro: é o que o lojista está olhando
    take: LOTE,
  });

  let encontrados = 0;

  for (const item of candidatos) {
    // Carimba ANTES de consultar: se a consulta falhar no meio (rede, processo
    // morto), o item não fica preso sendo tentado em toda rodada.
    await prisma.itemEstoque.update({ where: { id: item.id }, data: { imagemBuscadaEm: agora } });

    try {
      const busca = await buscarPorGtin(item.gtin!);
      if (!busca.ok) { await dormir(PAUSA_MS); continue; }

      const baixada = await baixarImagem(busca.sugestoes[0]!.url);
      if (!baixada) { await dormir(PAUSA_MS); continue; }

      const ext = baixada.mimetype === 'image/jpeg' ? 'jpg' : baixada.mimetype.split('/')[1];
      const nome = `produto-${item.id}-${Date.now()}.${ext}`;
      await writeFile(path.join(UPLOADS_DIR, nome), baixada.buf);

      const atualizado = await prisma.itemEstoque.update({
        where: { id: item.id },
        data: { imagemUrl: `/uploads/${nome}`, imagemAutomatica: true },
      });
      // Replica para o PDV: a foto tem que chegar ao caixa, que é onde ela serve.
      await publicarProdutoUpsert(produtoDeItem(atualizado));
      encontrados++;
    } catch {
      // Falha de rede ou catálogo fora não pode derrubar o worker nem impedir os
      // próximos itens. O carimbo já foi posto; tenta de novo daqui a semanas.
    }
    await dormir(PAUSA_MS);
  }

  return { tentados: candidatos.length, encontrados };
}
