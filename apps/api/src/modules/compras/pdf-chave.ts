/**
 * Acha a CHAVE de acesso na camada de texto de um PDF (ADR-016, fase 3).
 *
 * Por que sem dependência: o objetivo aqui é estreito — encontrar 44 dígitos —,
 * não renderizar o documento. O texto de um PDF vive em content streams quase
 * sempre comprimidos com Flate, e `node:zlib` descomprime isso de fábrica. Uma
 * biblioteca de PDF completa (pdfjs e afins) resolveria mais casos, ao custo de
 * megabytes e de uma superfície grande para uma pergunta pequena. Se a taxa de
 * acerto em notas reais decepcionar, este arquivo é o ponto de troca — nada mais
 * no motor depende de como o texto foi obtido.
 *
 * Limite conhecido e assumido: PDF cujo texto usa fonte com codificação própria
 * (CID/subset sem ToUnicode) não devolve dígitos legíveis, e PDF que é só imagem
 * (foto/scan) não tem camada de texto nenhuma. Nesses casos a resposta é "não
 * achei" — e o usuário digita a chave ou usa o cadastro manual, que é exatamente
 * o que ele faria sem esta função. Nunca é pior que o estado anterior.
 */
import { inflateSync } from 'node:zlib';
import { chavePlausivel } from '@churrascaria/shared';

/** Descomprime todos os streams que forem Flate; devolve o conteúdo concatenado. */
function conteudoDosStreams(pdf: Buffer): string {
  const partes: string[] = [];
  const marcador = Buffer.from('stream');
  const fim = Buffer.from('endstream');

  let i = 0;
  while (i < pdf.length) {
    const ini = pdf.indexOf(marcador, i);
    if (ini < 0) break;
    // `endstream` também contém "stream": pula quando o casamento for o fim de um bloco.
    if (ini >= 3 && pdf.subarray(ini - 3, ini + 6).toString('latin1') === 'endstream') { i = ini + 6; continue; }

    const fimBloco = pdf.indexOf(fim, ini);
    if (fimBloco < 0) break;

    // pula o EOL logo após a palavra `stream` (\r\n, \n ou \r)
    let dado = ini + marcador.length;
    if (pdf[dado] === 0x0d) dado++;
    if (pdf[dado] === 0x0a) dado++;

    const bruto = pdf.subarray(dado, fimBloco);
    try {
      partes.push(inflateSync(bruto).toString('latin1'));
    } catch {
      // Não comprimido (ou filtro que não tratamos): aproveita como está.
      partes.push(bruto.toString('latin1'));
    }
    i = fimBloco + fim.length;
  }
  return partes.join('\n');
}

/**
 * Texto legível dos operadores de exibição do PDF.
 *
 * Junta com ESPAÇO de propósito: sem separador, números vizinhos grudariam e
 * formariam sequências de 44 dígitos que não existem no documento.
 */
function textoDeConteudo(conteudo: string): string {
  const saida: string[] = [];

  // O PDF escreve texto de dois jeitos, e os dois aparecem em DANFE real:
  //   literal  `(texto) Tj`          — legível direto
  //   hexa     `<44414e4645> Tj`     — um byte por par de dígitos
  // Em `[(a) -250 (b)] TJ` os números entre os pedaços são kerning: ignorados.
  const pedacos = /\(((?:\\.|[^\\()])*)\)|<([0-9A-Fa-f\s]*)>/g;
  let m: RegExpExecArray | null;
  while ((m = pedacos.exec(conteudo)) !== null) {
    if (m[1] !== undefined) {
      saida.push(m[1].replace(/\\([()\\])/g, '$1').replace(/\\[nrtbf]/g, ' '));
      continue;
    }
    const hex = (m[2] ?? '').replace(/\s/g, '');
    if (hex.length < 2) continue;
    let txt = '';
    for (let i = 0; i + 1 < hex.length; i += 2) txt += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
    saida.push(txt);
  }
  return saida.join(' ');
}

/**
 * Procura a chave no texto.
 *
 * Só considera trechos que já parecem número (dígitos, espaço, ponto, hífen) — a
 * DANFE imprime a chave como um bloco só, em geral em grupos de 4.
 *
 * E valida ESTRUTURA, não só o DV. Numa DANFE real a linha da chave vem precedida
 * do indicador de Entrada/Saída ("1"), somando 45 dígitos: a janela do offset 0
 * passou no DV por acaso e descrevia uma nota impossível (UF de outro estado, mês
 * 60, modelo inexistente), enquanto a chave verdadeira estava um dígito à frente.
 * `chavePlausivel` derruba a primeira e aceita a segunda.
 */
export function acharChaveNoTexto(texto: string): string | null {
  for (const trecho of texto.match(/[\d][\d .\-]{40,}/g) ?? []) {
    const digitos = trecho.replace(/\D/g, '');
    for (let i = 0; i + 44 <= digitos.length; i++) {
      const cand = digitos.slice(i, i + 44);
      if (chavePlausivel(cand)) return cand;
    }
  }
  return null;
}

/** Chave de acesso a partir do PDF, ou null quando não há camada de texto útil. */
export function acharChaveNoPdf(pdf: Buffer): string | null {
  if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') return null;
  return acharChaveNoTexto(textoDeConteudo(conteudoDosStreams(pdf)));
}
