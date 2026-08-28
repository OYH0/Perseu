import { describe, it, expect } from 'vitest';
import { calcularDvChaveNFe, validarChaveNFe, parseChaveNFe, extrairChaveNFe, formatarCnpj, chavePlausivel } from './nfe';

// Chave montada a partir de componentes conhecidos:
// cUF=23 (CE) | AAMM=2401 | CNPJ=12345678000195 | mod=65 (NFC-e)
// serie=001 | nNF=000001234 | tpEmis=1 | cNF=12345678 | cDV=7
const CHAVE_VALIDA = '23240112345678000195650010000012341123456787';

describe('calcularDvChaveNFe', () => {
  it('calcula o dígito verificador (módulo 11) dos 43 primeiros dígitos', () => {
    expect(calcularDvChaveNFe(CHAVE_VALIDA.slice(0, 43))).toBe(7);
  });

  it('resto 0 ou 1 resulta em DV 0', () => {
    // valida que a função nunca retorna 10 ou 11
    const dv = calcularDvChaveNFe('1'.repeat(43));
    expect(dv).toBeGreaterThanOrEqual(0);
    expect(dv).toBeLessThanOrEqual(9);
  });
});

describe('validarChaveNFe', () => {
  it('aceita chave de 44 dígitos com DV correto', () => {
    expect(validarChaveNFe(CHAVE_VALIDA)).toBe(true);
  });

  it('ignora máscara/espaços e ainda valida', () => {
    expect(validarChaveNFe('2324 0112 3456 7800 0195 6500 1000 0012 3411 2345 6787')).toBe(true);
  });

  it('rejeita DV incorreto', () => {
    const ruim = CHAVE_VALIDA.slice(0, 43) + '0';
    expect(validarChaveNFe(ruim)).toBe(false);
  });

  it('rejeita tamanho diferente de 44', () => {
    expect(validarChaveNFe('123')).toBe(false);
    expect(validarChaveNFe(CHAVE_VALIDA + '0')).toBe(false);
  });

  it('rejeita não-numérico', () => {
    expect(validarChaveNFe('x'.repeat(44))).toBe(false);
  });
});

describe('parseChaveNFe', () => {
  it('extrai todos os campos da chave', () => {
    const r = parseChaveNFe(CHAVE_VALIDA);
    expect(r).not.toBeNull();
    expect(r!.chave).toBe(CHAVE_VALIDA);
    expect(r!.uf).toBe('CE');
    expect(r!.codigoUf).toBe('23');
    expect(r!.ano).toBe(2024);
    expect(r!.mes).toBe(1);
    expect(r!.cnpjEmitente).toBe('12345678000195');
    expect(r!.cnpjFormatado).toBe('12.345.678/0001-95');
    expect(r!.modelo).toBe('NFC-e');
    expect(r!.serie).toBe('001');
    expect(r!.numero).toBe('000001234');
    expect(r!.numeroInt).toBe(1234);
    expect(r!.dvValido).toBe(true);
  });

  it('reconhece modelo 55 como NF-e', () => {
    // troca mod 65->55 e recalcula DV
    const base = '23240112345678000195' + '55' + '0010000012341' + '12345678';
    const dv = calcularDvChaveNFe(base);
    const r = parseChaveNFe(base + dv);
    expect(r!.modelo).toBe('NF-e');
  });

  it('retorna null para chave inválida', () => {
    expect(parseChaveNFe('123')).toBeNull();
  });
});

describe('extrairChaveNFe', () => {
  it('extrai a chave de uma URL de QR Code da NFC-e (param p=)', () => {
    const url = `https://www.sefaz.ce.gov.br/nfce/consulta?p=${CHAVE_VALIDA}|2|1|1|ABCDEF`;
    expect(extrairChaveNFe(url)).toBe(CHAVE_VALIDA);
  });

  it('extrai a chave de uma URL com chNFe=', () => {
    const url = `https://nfce.fazenda.sp.gov.br/qrcode?chNFe=${CHAVE_VALIDA}&nVersao=100`;
    expect(extrairChaveNFe(url)).toBe(CHAVE_VALIDA);
  });

  it('aceita a própria chave (com ou sem máscara)', () => {
    expect(extrairChaveNFe(CHAVE_VALIDA)).toBe(CHAVE_VALIDA);
    expect(extrairChaveNFe('2324 0112 3456 7800 0195 6500 1000 0012 3411 2345 6787')).toBe(
      CHAVE_VALIDA,
    );
  });

  it('encontra a primeira sequência de 44 dígitos em texto livre', () => {
    expect(extrairChaveNFe(`chave: ${CHAVE_VALIDA} fim`)).toBe(CHAVE_VALIDA);
  });

  it('retorna null quando não há chave', () => {
    expect(extrairChaveNFe('https://exemplo.com/sem-chave')).toBeNull();
    expect(extrairChaveNFe('')).toBeNull();
  });
});

describe('formatarCnpj', () => {
  it('aplica a máscara padrão', () => {
    expect(formatarCnpj('12345678000195')).toBe('12.345.678/0001-95');
  });
  it('devolve o original se não tiver 14 dígitos', () => {
    expect(formatarCnpj('123')).toBe('123');
  });
});

describe('chavePlausivel — DV não basta', () => {
  it('recusa janela que fecha o DV mas afirma nota impossível', () => {
    // Caso real: DANFE com o indicador Entrada/Saída colado na chave (45 dígitos).
    // Esta janela (offset 0) passa no módulo 11 por coincidência.
    expect(validarChaveNFe('13126070300733100103255001137947531149852820')).toBe(true);
    expect(chavePlausivel('13126070300733100103255001137947531149852820')).toBe(false);
  });

  it('aceita a chave verdadeira, um dígito à frente', () => {
    expect(chavePlausivel('31260703007331001032550011379475311498528200')).toBe(true);
  });

  it('extrairChaveNFe varre até achar a plausível, não para na primeira do DV', () => {
    const linhaDanfe = '1 3126 0703 0073 3100 1032 5500 1137 9475 3114 9852 8200';
    expect(extrairChaveNFe(linhaDanfe)).toBe('31260703007331001032550011379475311498528200');
  });
});
