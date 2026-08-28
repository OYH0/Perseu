/**
 * Busca do XML oficial na SEFAZ a partir da CHAVE de acesso (ADR-016, fase 2).
 *
 * Por que existe: a chave de 44 dígitos está impressa em toda DANFE e no QR Code.
 * Tendo a chave, o XML **autorizado** pode ser baixado da SEFAZ — e aí o motor de
 * Compras recebe o mesmo insumo determinístico de sempre (`extrairDeXml`), com
 * validade jurídica, em vez de um texto interpretado por OCR. Isso importa porque
 * a cascata alimenta estoque, custo médio e conta a pagar: erro de leitura aqui
 * não vira "texto errado", vira dado financeiro errado (ADR-007/016).
 *
 * Seam, no padrão do `notify.service`: funciona SEM credencial, dizendo com
 * clareza que não está configurada — nunca finge que buscou.
 *
 * ── O que falta para ligar (decisão de negócio + infra, não código de motor) ──
 *
 * O caminho escolhido foi **SEFAZ direta com certificado A1**. Implicações reais:
 *
 * 1. Web service: `NFeDistribuicaoDFe` (SVRS, nacional), operação `consChNFe`.
 *    É SOAP sobre HTTPS com **mTLS** — o certificado A1 (.pfx) é a identidade do
 *    cliente na conexão (`https.Agent({ pfx, passphrase })`).
 *
 * 2. **Manifestação.** Consultar por chave sem ter manifestado costuma devolver
 *    apenas o *resumo* (`resNFe`: emitente, valor, data) — que NÃO tem itens, e
 *    portanto não serve para o matching nem para o estoque. Para receber o
 *    `procNFe` completo normalmente é preciso registrar antes a Ciência da
 *    Operação (evento 210210) via `RecepcaoEvento`. Confirme a regra vigente com
 *    a contabilidade antes de prometer o fluxo automático ao cliente.
 *
 * 3. **Multi-tenant.** O certificado é por CNPJ, e cada empresa é um tenant
 *    (ADR-009/013). Ligar isso significa guardar o .pfx e a senha DE CADA CLIENTE
 *    — material de credencial de terceiro, com renovação anual. Precisa de decisão
 *    explícita sobre onde/como guardar (cofre, criptografia em repouso, quem pode
 *    ler) antes de existir tabela. Por isso a resolução da credencial está isolada
 *    em `credencialDaEmpresa()`: hoje lê env; amanhã lê o cofre, sem tocar no resto.
 *
 * 4. **Cobre NF-e, não NFS-e.** Nota de serviço é municipal e não trafega no DFe
 *    da SEFAZ. Para NFS-e o caminho continua sendo XML da prefeitura ou OCR
 *    (`ia-extrator.ts::extrairPorIa`).
 */

export type ResultadoBusca =
  | { ok: true; xml: string }
  | { ok: false; motivo: string; code: 'sem_credencial' | 'nao_encontrado' | 'falha_sefaz' };

/**
 * Credencial da empresa para falar com a SEFAZ.
 *
 * Hoje: env único (serve para uma instalação de um cliente só, que é o caso de
 * homologação). Quando virar multi-tenant de verdade, esta função passa a ler o
 * cofre por `empresaId` — e nada mais neste arquivo muda.
 */
function credencialDaEmpresa(_empresaId: string): { pfxBase64: string; senha: string } | null {
  const pfxBase64 = process.env['SEFAZ_CERT_PFX_BASE64'] ?? '';
  const senha = process.env['SEFAZ_CERT_SENHA'] ?? '';
  if (!pfxBase64 || !senha) return null;
  return { pfxBase64, senha };
}

/** A busca automática está ligada para esta empresa? Usado pela UI para não prometer o que não faz. */
export function buscaSefazDisponivel(empresaId: string): boolean {
  return credencialDaEmpresa(empresaId) !== null;
}

/**
 * Busca o XML autorizado de uma NF-e pela chave.
 *
 * Sem credencial configurada devolve `ok: false` com motivo legível — o chamador
 * mostra isso ao usuário e oferece o caminho manual. Nunca lança.
 */
export async function buscarXmlPorChave(empresaId: string, chave: string): Promise<ResultadoBusca> {
  const cred = credencialDaEmpresa(empresaId);
  if (!cred) {
    return {
      ok: false,
      code: 'sem_credencial',
      motivo:
        'Busca automática na SEFAZ não configurada (falta o certificado digital A1). ' +
        'Envie o XML da NF-e ou cadastre o documento manualmente.',
    };
  }

  // Ponto de implementação: montar o envelope SOAP de NFeDistribuicaoDFe/consChNFe,
  // abrir a conexão mTLS com o .pfx da empresa, e devolver o <procNFe> de dentro do
  // <docZip> (gzip + base64). Enquanto não estiver implementado, é honesto dizer que
  // a credencial existe mas o transporte ainda não — em vez de devolver vazio como
  // se a nota não existisse.
  void chave;
  return {
    ok: false,
    code: 'falha_sefaz',
    motivo:
      'Certificado configurado, mas o transporte com a SEFAZ ainda não foi implementado. ' +
      'Envie o XML da NF-e ou cadastre o documento manualmente.',
  };
}
