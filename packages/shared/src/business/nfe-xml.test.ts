import { describe, it, expect } from 'vitest';
import { parseNFeXml } from './nfe-xml';

const XML_NFE = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
  <NFe>
    <infNFe Id="NFe35260612345678000190550010000123451000123456" versao="4.00">
      <ide>
        <cUF>35</cUF>
        <nNF>12345</nNF>
        <serie>1</serie>
        <dhEmi>2026-06-13T10:30:00-03:00</dhEmi>
      </ide>
      <emit>
        <CNPJ>12345678000190</CNPJ>
        <xNome>Frigorifico XYZ Ltda</xNome>
      </emit>
      <det nItem="1">
        <prod>
          <cProd>PIC001</cProd>
          <cEAN>7891234567895</cEAN>
          <xProd>PICANHA BOV RESF</xProd>
          <NCM>02013000</NCM>
          <uCom>KG</uCom>
          <qCom>25.0000</qCom>
          <vUnCom>48.9000000000</vUnCom>
          <vProd>1222.50</vProd>
        </prod>
      </det>
      <det nItem="2">
        <prod>
          <cProd>FRA002</cProd>
          <cEAN>SEM GTIN</cEAN>
          <xProd>FRALDINHA BOV RESF</xProd>
          <uCom>KG</uCom>
          <qCom>20.0000</qCom>
          <vUnCom>31.5000000000</vUnCom>
          <vProd>630.00</vProd>
        </prod>
      </det>
      <total>
        <ICMSTot>
          <vNF>1852.50</vNF>
        </ICMSTot>
      </total>
      <cobr>
        <dup>
          <nDup>001</nDup>
          <dVenc>2026-07-13</dVenc>
          <vDup>926.25</vDup>
        </dup>
        <dup>
          <nDup>002</nDup>
          <dVenc>2026-08-12</dVenc>
          <vDup>926.25</vDup>
        </dup>
      </cobr>
    </infNFe>
  </NFe>
</nfeProc>`;

describe('parseNFeXml', () => {
  it('extrai emitente, número, valor e chave', () => {
    const nfe = parseNFeXml(XML_NFE)!;
    expect(nfe).not.toBeNull();
    expect(nfe.emitenteNome).toBe('Frigorifico XYZ Ltda');
    expect(nfe.emitenteCnpj).toBe('12345678000190');
    expect(nfe.numero).toBe('12345');
    expect(nfe.serie).toBe('1');
    expect(nfe.valorTotal).toBe(1852.5);
    expect(nfe.chave).toBe('35260612345678000190550010000123451000123456');
    expect(nfe.dataEmissao).toBe('2026-06-13');
  });

  it('extrai os itens com quantidade/unidade/valores', () => {
    const nfe = parseNFeXml(XML_NFE)!;
    expect(nfe.itens).toHaveLength(2);
    expect(nfe.itens[0]).toMatchObject({
      descricao: 'PICANHA BOV RESF', codigoFornecedor: 'PIC001',
      quantidade: 25, unidade: 'KG', valorUnitario: 48.9, valorTotal: 1222.5,
    });
    expect(nfe.itens[1]!.descricao).toBe('FRALDINHA BOV RESF');
  });

  it('extrai GTIN e NCM válidos; "SEM GTIN" vira null', () => {
    const nfe = parseNFeXml(XML_NFE)!;
    expect(nfe.itens[0]!.gtin).toBe('7891234567895'); // EAN válido
    expect(nfe.itens[0]!.ncm).toBe('02013000');
    expect(nfe.itens[1]!.gtin).toBeNull();             // "SEM GTIN" → null
  });

  it('extrai as duplicatas (parcelas) com vencimento', () => {
    const nfe = parseNFeXml(XML_NFE)!;
    expect(nfe.parcelas).toHaveLength(2);
    expect(nfe.parcelas[0]).toMatchObject({ numero: '001', vencimento: '2026-07-13', valor: 926.25 });
    expect(nfe.parcelas[1]!.vencimento).toBe('2026-08-12');
  });

  it('retorna null para conteúdo que não é NF-e', () => {
    expect(parseNFeXml('<html><body>oi</body></html>')).toBeNull();
    expect(parseNFeXml('')).toBeNull();
  });
});
