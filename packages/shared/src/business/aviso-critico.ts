/**
 * O que anunciar, de um lote de alertas críticos.
 *
 * Os clientes (web/desktop e celular) repetem a mesma pergunta a cada consulta:
 * "destes críticos pendentes, quais o usuário ainda NÃO viu?". A resposta tem
 * três armadilhas, e é por isso que ela mora aqui, pura e testada, em vez de
 * espalhada em dois `useEffect`:
 *
 * 1. **A primeira observação não anuncia nada.** Ao abrir o app existem N
 *    críticos pendentes acumulados; dispará-los todos seria uma saraivada de
 *    notificações sobre coisas que o usuário já convive. A primeira leitura só
 *    registra o que existe. Anúncio é para o que CHEGOU depois.
 * 2. **Teto por rodada.** Uma importação ou o job noturno podem criar dez
 *    críticos de uma vez. Dez pop-ups seguidos fazem o usuário desligar tudo —
 *    e aí ele não recebe nem o que importa. Passando do teto, os primeiros vão
 *    nominalmente e o resto vira contagem.
 * 3. **Já visto é para sempre.** O alerta continua pendente até ser lido; sem
 *    memória, toda consulta reanunciaria o mesmo problema.
 */

export interface AlertaAnunciavel {
  id: string;
  titulo: string;
  descricao?: string | null;
}

export interface Anuncio<T extends AlertaAnunciavel> {
  /** Os que devem virar pop-up agora, já respeitado o teto. */
  anunciar: T[];
  /** Quantos ficaram de fora do teto — vira "e mais N". 0 quando coube tudo. */
  excedente: number;
  /** Novo conjunto de ids vistos, para guardar e passar na próxima chamada. */
  vistos: string[];
}

/**
 * @param criticos críticos PENDENTES agora (não lidos)
 * @param vistos   ids já anunciados; `null` = primeira observação desta sessão
 * @param teto     máximo de pop-ups numa rodada
 */
export function decidirAnuncio<T extends AlertaAnunciavel>(
  criticos: readonly T[],
  vistos: readonly string[] | null,
  teto = 3,
): Anuncio<T> {
  const idsAgora = criticos.map((a) => a.id);

  // Primeira observação: registra e cala. Ver armadilha 1.
  if (vistos === null) return { anunciar: [], excedente: 0, vistos: idsAgora };

  const conhecidos = new Set(vistos);
  const novos = criticos.filter((a) => !conhecidos.has(a.id));

  // O que já sumiu da lista (foi lido/resolvido) pode sair da memória — senão ela
  // cresce sem limite numa sessão longa. Guarda-se a união do que ainda está
  // pendente com o que acabou de ser anunciado.
  const proximosVistos = Array.from(new Set([...idsAgora, ...novos.map((a) => a.id)]));

  return {
    anunciar: novos.slice(0, teto),
    excedente: Math.max(0, novos.length - teto),
    vistos: proximosVistos,
  };
}
