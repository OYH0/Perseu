/**
 * Validação de código de barras GTIN (EAN-8/12/13/14).
 *
 * O último dígito é um verificador calculado dos anteriores. Conferi-lo antes de
 * consultar catálogo externo evita o erro mais comum do mundo real: dígito
 * trocado ao digitar à mão. Um GTIN com typo tem chance real de coincidir com
 * OUTRO produto existente — e aí a busca automática traria a foto errada, sem
 * ninguém perceber.
 *
 * Não protege contra tudo: um código digitado errado pode, por acaso, ser válido
 * e pertencer a outro produto. Protege contra a maioria, que é o que dá para
 * fazer sem pedir nada ao lojista.
 */

/** Soma ponderada 3/1 da direita para a esquerda — a regra do padrão GS1. */
export function gtinValido(codigo: string): boolean {
  const d = codigo.replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(d.length)) return false;
  if (/^0+$/.test(d)) return false; // todos zeros não é produto, é preenchimento

  const digitos = d.split('').map(Number);
  const verificador = digitos.pop()!;

  // Da direita para a esquerda, alternando peso 3 e 1.
  let soma = 0;
  for (let i = digitos.length - 1, peso = 3; i >= 0; i--, peso = peso === 3 ? 1 : 3) {
    soma += digitos[i]! * peso;
  }
  return (10 - (soma % 10)) % 10 === verificador;
}
