/**
 * Parser da chave de acesso de NF-e / NFC-e (44 dígitos).
 *
 * A chave de acesso impressa no DANFE/cupom e codificada no QR Code é
 * determinística e contém, de forma offline e verificável:
 *   cUF(2) AAMM(4) CNPJ(14) mod(2) serie(3) nNF(9) tpEmis(1) cNF(8) cDV(1)
 *
 * IMPORTANTE: o VALOR (R$) e os ITENS da nota NÃO estão na chave. Para obtê-los
 * é necessário consultar a SEFAZ (webservice com certificado digital A1/A3 ou
 * scraping do portal estadual). Aqui extraímos apenas o que a chave carrega.
 */

const UF_POR_CODIGO: Record<string, string> = {
  '11': 'RO', '12': 'AC', '13': 'AM', '14': 'RR', '15': 'PA', '16': 'AP', '17': 'TO',
  '21': 'MA', '22': 'PI', '23': 'CE', '24': 'RN', '25': 'PB', '26': 'PE', '27': 'AL',
  '28': 'SE', '29': 'BA', '31': 'MG', '32': 'ES', '33': 'RJ', '35': 'SP', '41': 'PR',
  '42': 'SC', '43': 'RS', '50': 'MS', '51': 'MT', '52': 'GO', '53': 'DF',
};

function apenasDigitos(s: string | undefined | null): string {
  return (s ?? '').replace(/\D/g, '');
}

/** Dígito verificador da chave (módulo 11, pesos 2..9 da direita p/ esquerda). */
export function calcularDvChaveNFe(chave43: string): number {
  const dig = apenasDigitos(chave43).slice(0, 43);
  let soma = 0;
  let peso = 2;
  for (let i = dig.length - 1; i >= 0; i--) {
    soma += Number(dig[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  const dv = 11 - resto;
  return dv >= 10 ? 0 : dv;
}

/** true se a string limpa tem 44 dígitos e o DV confere. */
export function validarChaveNFe(entrada: string): boolean {
  const c = apenasDigitos(entrada);
  if (c.length !== 44) return false;
  return calcularDvChaveNFe(c.slice(0, 43)) === Number(c[43]);
}

/** Aplica a máscara 00.000.000/0000-00; devolve o original se não tiver 14 dígitos. */
export function formatarCnpj(cnpj: string): string {
  const d = apenasDigitos(cnpj);
  if (d.length !== 14) return cnpj;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

export interface ChaveNFe {
  chave: string;
  codigoUf: string;
  uf: string;
  ano: number;
  mes: number;
  cnpjEmitente: string;
  cnpjFormatado: string;
  modelo: 'NF-e' | 'NFC-e' | 'desconhecido';
  modeloCodigo: string;
  serie: string;
  numero: string;
  numeroInt: number;
  dvValido: boolean;
}

/** Decompõe uma chave de 44 dígitos. Retorna null se não tiver 44 dígitos. */
export function parseChaveNFe(entrada: string): ChaveNFe | null {
  const c = apenasDigitos(entrada);
  if (c.length !== 44) return null;

  const codigoUf = c.slice(0, 2);
  const aa = Number(c.slice(2, 4));
  const mm = Number(c.slice(4, 6));
  const cnpj = c.slice(6, 20);
  const mod = c.slice(20, 22);
  const serie = c.slice(22, 25);
  const numero = c.slice(25, 34);

  const modelo = mod === '55' ? 'NF-e' : mod === '65' ? 'NFC-e' : 'desconhecido';

  return {
    chave: c,
    codigoUf,
    uf: UF_POR_CODIGO[codigoUf] ?? '??',
    ano: 2000 + aa,
    mes: mm,
    cnpjEmitente: cnpj,
    cnpjFormatado: formatarCnpj(cnpj),
    modelo,
    modeloCodigo: mod,
    serie,
    numero,
    numeroInt: Number(numero),
    dvValido: calcularDvChaveNFe(c.slice(0, 43)) === Number(c[43]),
  };
}

/**
 * A chave é plausível como NF-e/NFC-e de verdade?
 *
 * O DV sozinho NÃO basta quando se procura a chave dentro de um texto: qualquer
 * janela de 44 dígitos tem ~1 em 11 de passar no módulo 11 por acaso. Caso real
 * que motivou isto: a DANFE imprime "0: Entrada 1: Saída" logo antes da chave, e
 * a linha vira 45 dígitos — a janela do offset 0 passou no DV e descrevia uma
 * nota impossível (UF 13/AM para uma empresa de MG, mês 60, modelo 25), enquanto
 * a chave verdadeira começava no offset 1.
 *
 * Então checa-se também o que a chave AFIRMA: UF existente, mês 1-12, e modelo
 * 55 (NF-e) ou 65 (NFC-e) — os únicos que usam este formato de chave.
 */
export function chavePlausivel(entrada: string): boolean {
  const c = parseChaveNFe(entrada);
  if (!c || !c.dvValido) return false;
  if (!(c.codigoUf in UF_POR_CODIGO)) return false;
  if (c.mes < 1 || c.mes > 12) return false;
  return c.modelo !== 'desconhecido';
}

/**
 * Extrai a chave de 44 dígitos a partir do conteúdo lido do QR Code
 * (URL da SEFAZ), da própria chave (com/sem máscara) ou de texto livre.
 * Retorna null quando não encontra.
 */
export function extrairChaveNFe(conteudo: string): string | null {
  if (!conteudo) return null;

  // 1) Parâmetros nomeados comuns nas URLs de QR (p=, chNFe=, chave=)
  const porParam =
    /[?&](?:p|chnfe|chave)=([^|&\s]+)/i.exec(conteudo) ?? null;
  if (porParam) {
    const cand = apenasDigitos(porParam[1]);
    if (cand.length >= 44) {
      const chave = cand.slice(0, 44);
      if (validarChaveNFe(chave)) return chave;
    }
  }

  // 2) Janela deslizante sobre os dígitos. Não basta pegar a PRIMEIRA que fecha o
  //    DV: numa DANFE o dígito de Entrada/Saída vem colado à chave, e a janela do
  //    offset 0 pode passar no DV descrevendo uma nota impossível. Por isso o teste
  //    é `chavePlausivel`, e a varredura continua até achar uma que se sustente.
  const limpo = apenasDigitos(conteudo);
  for (let i = 0; i + 44 <= limpo.length; i++) {
    const cand = limpo.slice(i, i + 44);
    if (chavePlausivel(cand)) return cand;
  }

  return null;
}
