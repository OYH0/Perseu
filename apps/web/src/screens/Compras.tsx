import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Paginated } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { useGrupo } from '../grupo/GrupoContext';
import { Badge, Button, Card, Input, PageHeader, thStyle, tdStyle } from '../ui/primitives';
import { formatarMoeda } from '@churrascaria/shared';
import { Modal } from '../ui/Modal';
import { Segmented } from '../ui/Segmented';
import { ScannerNota } from '../ui/ScannerNota';
import { Icons } from '../ui/icons';
import { RastreabilidadeTimeline } from './rastreabilidade/Timeline';

/* ─── Tipos ─── */
interface DocLinha {
  id: string; origem: string; status: string;
  fornecedorNome: string | null; numeroNota: string | null;
  dataEmissao: string | null; valorTotal: string | null;
  confiancaMedia: string | null; _count: { itens: number };
}
interface ItemDoc {
  id: string; descricaoNota: string; quantidade: string; unidade: string | null;
  valorUnitario: string; valorTotal: string;
  gtin: string | null; codigoFornecedor: string | null;
  produtoId: string | null; produtoNomeSnapshot: string | null;
  confianca: string | null; statusVinculo: string;
  produto: { id: string; nome: string; custoUnitario: string; quantidadeAtual: string } | null;
}
interface DocDetalhe {
  id: string; status: string; fornecedorNome: string | null; fornecedorCnpj: string | null;
  numeroNota: string | null; dataEmissao: string | null; valorTotal: string | null;
  condicaoPagamento: string | null; confiancaMedia: string | null;
  itens: ItemDoc[];
  despesas: { id: string; dataVencimento: string; valor: string; status: string; descricao: string }[];
  pedido: { id: string; numero: string; status: string } | null;
}
interface ProdutoOpt { id: string; nome: string }
interface RastroEtapa { etapa: string; ok: boolean; detalhe: string; refId?: string | null }
interface RastroResp {
  origem: { numeroNota: string | null; fornecedorNome: string | null; status: string; lancado: boolean };
  etapas: RastroEtapa[];
  pedido: { id: string; numero: string; status: string } | null;
  movimentacoes: { id: string; produto: string; quantidade: number; custoUnitario: number; data: string }[];
  despesas: { id: string; descricao: string; valor: number; status: string; dataVencimento: string }[];
  totais: { contasAPagar: number; contasNoFluxo: number; movimentacoes: number };
}

const STATUS_DOC: Record<string, { tone: 'success' | 'warning' | 'danger' | 'accent' | 'neutral' | 'info'; label: string }> = {
  recebido: { tone: 'neutral', label: 'Recebido' },
  conferencia: { tone: 'warning', label: 'Em conferência' },
  lancado: { tone: 'success', label: 'Lançado' },
  erro: { tone: 'danger', label: 'Erro' },
  descartado: { tone: 'neutral', label: 'Descartado' },
};
const VINC_TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral' | 'info'> = {
  vinculado: 'success', sugerido: 'warning', pendente: 'danger', ignorado: 'neutral', novo: 'info',
};
const brl = (v: string | number | null) => (v == null ? '—' : `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`);
const dt = (v: string | null) => (v ? new Date(v).toLocaleDateString('pt-BR') : '—');

export function Compras() {
  const { empresaSelecionada, podeAcao } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const qc = useQueryClient();
  const [abrirEnvio, setAbrirEnvio] = useState(false);
  const [docAberto, setDocAberto] = useState<string | null>(null);

  const lista = useQuery({
    queryKey: ['compras', 'documentos', empresaId],
    queryFn: async () => (await api.get<{ documentos: DocLinha[] }>('/compras/documentos', { params: { empresaId } })).data.documentos,
    enabled: !!empresaId,
  });

  return (
    <div>
      <PageHeader
        icon={<Icons.box size={18} />}
        title="Compras"
        subtitle="O documento do fornecedor entra uma vez — estoque, custo, despesa e conta a pagar nascem daqui"
        actions={podeAcao('estoque', 'criar') ? <Button variant="primary" icon={<Icons.plus size={13} />} onClick={() => setAbrirEnvio(true)}>Receber documento</Button> : undefined}
      />

      <Card padding={0}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--bd-1)' }}>
              <th style={thStyle}>Fornecedor</th>
              <th style={thStyle}>Nota</th>
              <th style={thStyle}>Emissão</th>
              <th style={thStyle}>Itens</th>
              <th style={thStyle}>Valor</th>
              <th style={thStyle}>Confiança</th>
              <th style={thStyle}>Status</th>
              <th style={{ ...thStyle, textAlign: 'right' }}></th>
            </tr>
          </thead>
          <tbody>
            {lista.isLoading && <tr><td style={{ ...tdStyle, color: 'var(--fg-3)' }} colSpan={8}>Carregando…</td></tr>}
            {!lista.isLoading && (lista.data ?? []).length === 0 && (
              <tr><td style={{ ...tdStyle, color: 'var(--fg-3)' }} colSpan={8}>Nenhum documento recebido ainda. Clique em “Receber documento” e cole o XML da NF-e.</td></tr>
            )}
            {(lista.data ?? []).map((d) => (
              <tr key={d.id} style={{ borderBottom: '1px solid var(--bd-1)', cursor: 'pointer' }} onClick={() => setDocAberto(d.id)}>
                <td style={tdStyle}><div style={{ fontWeight: 600, color: 'var(--fg-0)' }}>{d.fornecedorNome ?? '—'}</div></td>
                <td style={tdStyle}>{d.numeroNota ?? '—'}</td>
                <td style={tdStyle}>{dt(d.dataEmissao)}</td>
                <td style={tdStyle} className="tabular">{d._count.itens}</td>
                <td style={tdStyle} className="tabular">{brl(d.valorTotal)}</td>
                <td style={tdStyle}>{d.confiancaMedia != null ? `${Math.round(Number(d.confiancaMedia))}%` : '—'}</td>
                <td style={tdStyle}><Badge tone={STATUS_DOC[d.status]?.tone ?? 'neutral'} dot>{STATUS_DOC[d.status]?.label ?? d.status}</Badge></td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  {/* A linha inteira já abre; o botão precisa parar a propagação
                      para não disparar duas vezes. Antes ele não fazia nada. */}
                  <Button size="sm" onClick={(e) => { e.stopPropagation(); setDocAberto(d.id); }}>Abrir</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {abrirEnvio && (
        <EnvioDocumento
          empresaId={empresaId}
          onClose={() => setAbrirEnvio(false)}
          onCriado={(id) => { setAbrirEnvio(false); qc.invalidateQueries({ queryKey: ['compras', 'documentos'] }); setDocAberto(id); }}
        />
      )}

      {docAberto && (
        <DetalheDocumento
          documentoId={docAberto}
          empresaId={empresaId}
          onClose={() => setDocAberto(null)}
          onMudou={() => { qc.invalidateQueries({ queryKey: ['compras', 'documentos'] }); }}
        />
      )}
    </div>
  );
}

/* ─── Modal: receber documento (XML) ─── */
interface PreviewParcela { numero: string; vencimento: string | null; valor: number }
interface PreviewItem { descricaoNota: string; quantidade: number; unidade: string | null; valorUnitario: number; desconto: number; valorLiquido: number; gtin: string | null; ncm: string | null; jaCadastrado: boolean; produtoNome: string | null; confianca: number; statusVinculo: string; unidadeProduto: string | null; unidadeCompativel: boolean }
interface PreviewCompra {
  nf: { fornecedorNome: string | null; fornecedorCnpj: string | null; numeroNota: string | null; serie: string | null; chaveNfe: string | null; dataEmissao: string | null };
  financeiro: { valorBruto: number | null; desconto: number | null; frete: number; outras: number; valorLiquido: number | null };
  fornecedor: { cadastrado: boolean; ativo: boolean; id: string | null; nome: string | null };
  pagamento: { aVista: boolean; parcelas: PreviewParcela[]; conferem: boolean; somaParcelas: number };
  itens: PreviewItem[];
  jaImportado: boolean;
  documentoExistenteId: string | null;
  avisos: string[];
}

interface IdentificacaoChave {
  chave: string; uf: string; emitenteCnpj: string; emitenteCnpjFormatado: string;
  modelo: string; serie: string; numero: string; competencia: string;
}
interface RespostaChave {
  /** null quando o documento veio por leitura de IA (NFS-e/foto não têm chave). */
  identificacao: IdentificacaoChave | null;
  jaImportado: boolean;
  documentoExistenteId: string | null;
  preview: PreviewCompra | null;
  xml?: string;
  buscaIndisponivel: string | null;
}

function EnvioDocumento({ empresaId, onClose, onCriado }: { empresaId: string; onClose: () => void; onCriado: (id: string) => void }) {
  const [modo, setModo] = useState<'xml' | 'chave' | 'manual'>('xml');
  // Pré-preenchimento vindo da chave: o que os 44 dígitos já revelam.
  const [prefill, setPrefill] = useState<IdentificacaoChave | null>(null);
  const [xml, setXml] = useState('');
  const [chave, setChave] = useState('');
  const [scanner, setScanner] = useState(false);
  const [respChave, setRespChave] = useState<RespostaChave | null>(null);
  const [preview, setPreview] = useState<PreviewCompra | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  // Entrada por CHAVE: a nota é identificada pela própria chave (emitente, UF,
  // número) mesmo quando a busca do XML não está ligada — e a duplicata é avisada
  // antes de qualquer conferência.
  // PDF: a chave sai da camada de texto no servidor — mesmo destino da chave
  // digitada, só muda por onde ela chegou.
  const capacidades = useQuery({
    queryKey: ['compras', 'capacidades', empresaId],
    queryFn: async () => (await api.get<{ xml: boolean; chave: boolean; buscaSefaz: boolean; ocr: boolean }>('/compras/capacidades', { params: { empresaId } })).data,
  });

  // Foto/print: sem camada de texto, só a IA lê. Só aparece se estiver configurada
  // — prometer um caminho que responde 501 seria pior que não oferecer.
  const porFoto = useMutation({
    mutationFn: async (arquivo: File) => {
      const fd = new FormData();
      fd.append('arquivo', arquivo);
      return (await api.post<RespostaChave>(`/compras/documentos/foto?empresaId=${empresaId}`, fd)).data;
    },
    onSuccess: (r) => { setErro(null); if (r.preview) setPreview(r.preview); },
    onError: (e: unknown) => setErro((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Falha ao ler a imagem.'),
  });

  const porPdf = useMutation({
    mutationFn: async (arquivo: File) => {
      const fd = new FormData();
      fd.append('arquivo', arquivo);
      return (await api.post<RespostaChave>(`/compras/documentos/upload?empresaId=${empresaId}`, fd)).data;
    },
    onSuccess: (r) => {
      setErro(null); setRespChave(r); if (r.identificacao) setChave(r.identificacao.chave);
      if (r.preview) { setPreview(r.preview); setXml(r.xml ?? ''); }
    },
    onError: (e: unknown) => setErro((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Falha ao ler o PDF.'),
  });

  const porChave = useMutation({
    mutationFn: async () => (await api.post<RespostaChave>('/compras/documentos/chave-preview', { chave, empresaId })).data,
    onSuccess: (r) => {
      setErro(null);
      setRespChave(r);
      if (r.preview) { setPreview(r.preview); setXml(r.xml ?? ''); }
    },
    onError: (e: unknown) => setErro((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Chave inválida.'),
  });

  const analisar = useMutation({
    mutationFn: async () => (await api.post<PreviewCompra>('/compras/documentos/xml-preview', { xml, empresaId })).data,
    onSuccess: (p) => { setErro(null); setPreview(p); },
    onError: (e: unknown) => setErro((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Falha ao ler o XML.'),
  });
  const confirmar = useMutation({
    mutationFn: async () => (await api.post('/compras/documentos/xml', { xml, empresaId })).data,
    onSuccess: (doc: { id: string }) => onCriado(doc.id),
    onError: (e: unknown) => {
      const data = (e as { response?: { data?: { error?: string; code?: string; documentoId?: string } } })?.response?.data;
      setErro(data?.error ?? 'Falha ao gravar.');
    },
  });

  async function lerArquivo(file: File | undefined) {
    if (!file) return;
    setErro(null); setPreview(null);
    setXml(await file.text());
  }

  // ── Etapa 1: como o documento entra ──
  if (!preview) {
    return (
      <>
      <Modal open onClose={onClose} title="Receber documento de compra" subtitle="Nada é gravado antes de você conferir" width={560}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Duas portas para o mesmo motor: o XML é o insumo ideal; a chave é o
              que existe impresso quando o fornecedor mandou papel ou PDF. */}
          <Segmented
            ariaLabel="Forma de entrada do documento"
            segmentos={[
              { id: 'xml', label: 'XML da NF-e' },
              { id: 'chave', label: 'Chave de acesso' },
              { id: 'manual', label: 'Manual' },
            ]}
            valor={modo}
            onChange={(m) => { setModo(m); setErro(null); setRespChave(null); }}
          />

          {modo === 'xml' && (
            <>
              <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '20px 16px', border: '1.5px dashed var(--bd-2)', borderRadius: 8, background: 'var(--bg-0)', cursor: 'pointer', textAlign: 'center' }}>
                <Icons.download size={20} />
                <span style={{ fontSize: 14, fontWeight: 500 }}>Selecionar arquivo XML da NF-e</span>
                <span style={{ fontSize: 13, color: 'var(--fg-3)' }}>ou cole o conteúdo abaixo</span>
                <input type="file" accept=".xml,text/xml,application/xml" style={{ display: 'none' }} onChange={(e) => lerArquivo(e.target.files?.[0])} />
              </label>
              <textarea
                value={xml}
                onChange={(e) => setXml(e.target.value)}
                rows={6}
                placeholder="<?xml version=&quot;1.0&quot;?> … cole aqui o XML da nota"
                style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid var(--bd-1)', background: 'var(--bg-0)', color: 'var(--fg-0)', fontSize: 14, fontFamily: 'var(--mono, monospace)', resize: 'vertical' }}
              />
            </>
          )}

          {modo === 'chave' && (
            <>
              <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }}>
                <div style={{ flex: 1 }}>
                  <label style={{ fontSize: 13, color: 'var(--fg-3)', display: 'block', marginBottom: 4 }}>
                    Chave de acesso — 44 dígitos impressos na DANFE
                  </label>
                  <Input
                    value={chave}
                    onChange={(e) => setChave(e.target.value)}
                    placeholder="0000 0000 0000 0000 0000 0000 0000 0000 0000 0000 0000"
                    style={{ width: '100%', fontFamily: 'var(--mono, monospace)' }}
                  />
                </div>
                <Button icon={<Icons.search size={13} />} onClick={() => setScanner(true)}>QR Code</Button>
              </div>

              {/* PDF da DANFE: a chave está na camada de texto, então não é OCR —
                  é leitura direta. Se o PDF for imagem, o erro diz isso. */}
              <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '12px 14px', border: '1.5px dashed var(--bd-2)', borderRadius: 8, background: 'var(--bg-0)', cursor: porPdf.isPending ? 'progress' : 'pointer', textAlign: 'center' }}>
                <Icons.download size={16} />
                <span style={{ fontSize: 14 }}>
                  {porPdf.isPending ? 'Lendo o PDF…' : 'ou envie o PDF da DANFE — a chave é lida do arquivo'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  style={{ display: 'none' }}
                  disabled={porPdf.isPending}
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) { setErro(null); setRespChave(null); porPdf.mutate(f); } }}
                />
              </label>

              {respChave?.identificacao && (
                <div style={{ border: '1px solid var(--bd-1)', borderRadius: 8, padding: 12, background: 'var(--bg-0)', fontSize: 14 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                    <Campo label="Emitente (CNPJ)"><span style={{ fontSize: 14, color: 'var(--fg-0)' }}>{respChave.identificacao.emitenteCnpjFormatado}</span></Campo>
                    <Campo label="UF"><span style={{ fontSize: 14, color: 'var(--fg-0)' }}>{respChave.identificacao.uf}</span></Campo>
                    <Campo label="Nota"><span style={{ fontSize: 14, color: 'var(--fg-0)' }}>{`nº ${respChave.identificacao.numero} · série ${respChave.identificacao.serie}`}</span></Campo>
                    <Campo label="Competência"><span style={{ fontSize: 14, color: 'var(--fg-0)' }}>{respChave.identificacao.competencia}</span></Campo>
                  </div>
                  {respChave.jaImportado && (
                    <div style={{ marginTop: 10, background: 'var(--warning-soft)', color: 'var(--warning)', padding: '8px 10px', borderRadius: 7 }}>
                      Esta nota já foi importada. Abra o documento existente em vez de lançar de novo.
                    </div>
                  )}
                  {respChave.buscaIndisponivel && !respChave.jaImportado && (
                    <div style={{ marginTop: 10, color: 'var(--fg-2)', lineHeight: 1.5 }}>
                      {respChave.buscaIndisponivel}
                      <div style={{ marginTop: 8 }}>
                        {/* A chave já deu emitente, número, série e competência —
                            resta digitar os itens, não a nota inteira. */}
                        <Button
                          icon={<Icons.edit size={13} />}
                          onClick={() => { setPrefill(respChave.identificacao); setModo('manual'); }}
                        >
                          Cadastrar manualmente com estes dados
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {capacidades.data?.ocr && (
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '12px 14px', border: '1.5px dashed var(--bd-2)', borderRadius: 8, background: 'var(--bg-0)', cursor: porFoto.isPending ? 'progress' : 'pointer', textAlign: 'center' }}>
                  <Icons.eye size={16} />
                  <span style={{ fontSize: 14 }}>
                    {porFoto.isPending ? 'Lendo o documento…' : 'ou envie uma foto / NFS-e — leitura assistida, com conferência'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    disabled={porFoto.isPending}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) { setErro(null); setRespChave(null); porFoto.mutate(f); } }}
                  />
                </label>
              )}

              <div style={{ fontSize: 13, color: 'var(--fg-3)', lineHeight: 1.5 }}>
                A chave identifica a nota na hora. Com a busca automática ligada, o XML
                oficial vem da SEFAZ — sem digitar valor nenhum.
                {capacidades.data?.ocr && ' Foto e NFS-e são lidas por IA: os campos incertos aparecem como aviso na conferência.'}
              </div>
            </>
          )}

          {modo === 'manual' && (
            <FormularioManual
              empresaId={empresaId}
              prefill={prefill}
              onCancelar={onClose}
              onCriado={onCriado}
              onErro={setErro}
            />
          )}

          {erro && <div style={{ background: 'var(--danger-soft)', color: 'var(--danger)', padding: '8px 10px', borderRadius: 7, fontSize: 14 }}>{erro}</div>}

          {modo !== 'manual' && (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
            <Button onClick={onClose}>Cancelar</Button>
            {modo === 'xml' ? (
              <Button variant="primary" disabled={xml.trim().length < 40 || analisar.isPending} onClick={() => analisar.mutate()}>
                {analisar.isPending ? 'Lendo…' : 'Analisar'}
              </Button>
            ) : respChave?.jaImportado && respChave.documentoExistenteId ? (
              <Button variant="primary" onClick={() => onCriado(respChave.documentoExistenteId!)}>Abrir documento</Button>
            ) : (
              <Button variant="primary" disabled={chave.replace(/\D/g, '').length < 44 || porChave.isPending} onClick={() => porChave.mutate()}>
                {porChave.isPending ? 'Consultando…' : 'Identificar nota'}
              </Button>
            )}
          </div>
          )}
        </div>
      </Modal>
      {scanner && (
        <ScannerNota
          open
          onClose={() => setScanner(false)}
          onConfirmar={(c) => { setChave(c.chave); setScanner(false); porChave.mutate(); }}
        />
      )}
      </>
    );
  }

  // ── Etapa 2: preview/conferência (nada gravado ainda) ──
  const p = preview;
  return (
    <Modal open onClose={onClose} title="Conferir antes de gravar" subtitle="Nada é salvo até você confirmar" width={760}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {p.avisos.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {p.avisos.map((a, i) => (
              <div key={i} style={{ display: 'flex', gap: 7, alignItems: 'flex-start', background: 'var(--warning-soft)', color: 'var(--warning)', padding: '7px 10px', borderRadius: 7, fontSize: 14 }}>
                <Icons.bell size={13} style={{ flexShrink: 0, marginTop: 1 }} />{a}
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          {/* Bloco 1 — NF-e */}
          <Bloco titulo="Nota Fiscal">
            <Linha rotulo="Fornecedor" valor={p.nf.fornecedorNome ?? '—'} />
            <Linha rotulo="CNPJ" valor={p.nf.fornecedorCnpj ?? '—'} />
            <Linha rotulo="Número / Série" valor={`${p.nf.numeroNota ?? '—'} / ${p.nf.serie ?? '—'}`} />
            <Linha rotulo="Emissão" valor={dt(p.nf.dataEmissao)} />
            <Linha rotulo="Cadastro" valor={p.fornecedor.cadastrado ? (p.fornecedor.ativo ? '✅ fornecedor cadastrado' : '⚠️ inativo') : '⚠️ novo (será criado)'} />
          </Bloco>

          {/* Bloco 2 — Financeiro */}
          <Bloco titulo="Financeiro">
            <Linha rotulo="Valor bruto" valor={brl(p.financeiro.valorBruto ?? 0)} />
            <Linha rotulo="Descontos" valor={`− ${brl(p.financeiro.desconto ?? 0)}`} />
            <Linha rotulo="Frete" valor={brl(p.financeiro.frete)} />
            <Linha rotulo="Outras desp." valor={brl(p.financeiro.outras)} />
            <Linha rotulo="Valor líquido" valor={brl(p.financeiro.valorLiquido ?? 0)} forte />
          </Bloco>
        </div>

        {/* Bloco 3 — Pagamento */}
        <Bloco titulo="Pagamento">
          {p.pagamento.aVista ? (
            <div style={{ fontSize: 14, color: 'var(--fg-1)' }}>À vista (sem duplicatas na nota)</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {p.pagamento.parcelas.map((pc) => (
                <div key={pc.numero} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
                  <span style={{ color: 'var(--fg-2)' }}>Parcela {pc.numero} · vence {dt(pc.vencimento)}</span>
                  <span className="mono tabular">{brl(pc.valor)}</span>
                </div>
              ))}
              {!p.pagamento.conferem && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: 'var(--danger)', fontWeight: 600, borderTop: '1px solid var(--bd-1)', paddingTop: 4, marginTop: 2 }}>
                  <span>⚠ Σ parcelas ≠ total da nota</span>
                  <span className="mono tabular">{brl(p.pagamento.somaParcelas)}</span>
                </div>
              )}
            </div>
          )}
        </Bloco>

        {/* Bloco 4 — Itens */}
        <div style={{ border: '1px solid var(--bd-1)', borderRadius: 8, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--bd-1)', background: 'var(--bg-0)', color: 'var(--fg-3)', fontSize: 12, textTransform: 'uppercase' }}>
                <th style={thStyle}>Produto</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Qtd</th>
                <th style={thStyle}>UN</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Unit</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Desc</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Total</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Estoque</th>
              </tr>
            </thead>
            <tbody>
              {p.itens.map((it, i) => (
                <tr key={i} style={{ borderBottom: '1px solid var(--bd-1)' }}>
                  <td style={tdStyle}>{it.descricaoNota}{it.gtin ? '' : <span style={{ color: 'var(--fg-3)' }}> · sem GTIN</span>}</td>
                  <td style={{ ...tdStyle, textAlign: 'right' }} className="mono tabular">{it.quantidade}</td>
                  <td style={tdStyle}>
                    {it.unidade ?? '—'}
                    {!it.unidadeCompativel && <span style={{ color: 'var(--danger)', fontWeight: 600 }} title={`Produto cadastrado em ${it.unidadeProduto}`}> ⚠≠{it.unidadeProduto}</span>}
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right' }} className="mono tabular">{brl(it.valorUnitario)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right' }} className="mono tabular">{it.desconto ? brl(it.desconto) : '—'}</td>
                  <td style={{ ...tdStyle, textAlign: 'right' }} className="mono tabular">{brl(it.valorLiquido)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>
                    {!it.jaCadastrado
                      ? <Badge tone="warning">novo</Badge>
                      : it.statusVinculo === 'vinculado'
                        ? <Badge tone="success">✓ cadastrado</Badge>
                        : <Badge tone="info">≈ sugerido {it.confianca}%</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {erro && <div style={{ background: 'var(--danger-soft)', color: 'var(--danger)', padding: '8px 10px', borderRadius: 7, fontSize: 14 }}>{erro}</div>}
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
          <Button onClick={() => { setPreview(null); setErro(null); }}>← Voltar</Button>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button onClick={onClose}>Cancelar</Button>
            {p.jaImportado && p.documentoExistenteId ? (
              <Button variant="primary" onClick={() => onCriado(p.documentoExistenteId!)}>Abrir documento existente</Button>
            ) : (
              <Button variant="primary" disabled={confirmar.isPending} onClick={() => confirmar.mutate()}>
                {confirmar.isPending ? 'Gravando…' : 'Confirmar e gravar'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div style={{ border: '1px solid var(--bd-1)', borderRadius: 8, padding: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>{titulo}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>{children}</div>
    </div>
  );
}
function Linha({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14 }}>
      <span style={{ color: 'var(--fg-3)' }}>{rotulo}</span>
      <span style={{ color: 'var(--fg-0)', fontWeight: forte ? 700 : 400, textAlign: 'right' }}>{valor}</span>
    </div>
  );
}

/* ─── Modal: detalhe / conferência / aprovação ─── */
function DetalheDocumento({ documentoId, empresaId, onClose, onMudou }: { documentoId: string; empresaId: string; onClose: () => void; onMudou: () => void }) {
  const qc = useQueryClient();
  const [erro, setErro] = useState<string | null>(null);
  const [criarPara, setCriarPara] = useState<ItemDoc | null>(null);

  const doc = useQuery({
    queryKey: ['compras', 'documento', documentoId],
    queryFn: async () => (await api.get<DocDetalhe>(`/compras/documentos/${documentoId}`, { params: { empresaId } })).data,
  });
  const produtos = useQuery({
    queryKey: ['compras', 'produtos-opt', empresaId],
    queryFn: async () => (await api.get<Paginated<ProdutoOpt>>('/estoque/itens', { params: { empresaId, pageSize: 500 } })).data.data,
    enabled: !!empresaId,
  });
  const rastro = useQuery({
    queryKey: ['compras', 'rastreabilidade', documentoId],
    queryFn: async () => (await api.get<RastroResp>(`/compras/documentos/${documentoId}/rastreabilidade`, { params: { empresaId } })).data,
    enabled: doc.data?.status === 'lancado',
  });

  const invalidar = () => { qc.invalidateQueries({ queryKey: ['compras', 'documento', documentoId] }); onMudou(); };

  const vincular = useMutation({
    mutationFn: async (p: { itemId: string; produtoId?: string | null; statusVinculo?: string }) =>
      (await api.patch(`/compras/itens/${p.itemId}`, { produtoId: p.produtoId, statusVinculo: p.statusVinculo, empresaId })).data,
    onSuccess: invalidar,
  });
  const aprovar = useMutation({
    mutationFn: async () => (await api.post(`/compras/documentos/${documentoId}/aprovar`, { empresaId })).data,
    onSuccess: invalidar,
    onError: (e: unknown) => setErro((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Não foi possível aprovar.'),
  });

  const d = doc.data;
  const lancado = d?.status === 'lancado';
  const pendentes = (d?.itens ?? []).filter((i) => i.statusVinculo !== 'vinculado' && i.statusVinculo !== 'ignorado').length;
  const podeAprovar = !lancado && pendentes === 0 && (d?.itens ?? []).some((i) => i.statusVinculo === 'vinculado');

  return (
    <Modal
      open
      onClose={onClose}
      title={d?.fornecedorNome ?? 'Documento de compra'}
      subtitle={d ? `${d.numeroNota ? `NF ${d.numeroNota} · ` : ''}${dt(d.dataEmissao)} · ${brl(d.valorTotal)}` : 'Carregando…'}
      width={840}
    >
      {!d ? (
        <div style={{ color: 'var(--fg-3)', fontSize: 14 }}>Carregando…</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {lancado && (
            <RastreabilidadeTimeline
              etapas={rastro.data?.etapas}
              derivados={rastro.data ? [
                { titulo: 'Entradas de estoque geradas', itens: rastro.data.movimentacoes.map((m) => ({ k: m.id, esq: m.produto, dir: `${m.quantidade} · custo ${brl(m.custoUnitario)}` })) },
                { titulo: 'Contas a pagar geradas', itens: rastro.data.despesas.map((dp) => ({ k: dp.id, esq: dp.descricao, dir: `${brl(dp.valor)} · ${dp.status} · vence ${dt(dp.dataVencimento)}` })) },
              ] : []}
            />
          )}

          {/* Itens */}
          <div style={{ border: '1px solid var(--bd-1)', borderRadius: 8, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--bd-1)', background: 'var(--bg-0)' }}>
                  <th style={thStyle}>Descrição na nota</th>
                  <th style={thStyle}>Qtd</th>
                  <th style={thStyle}>Vl. unit.</th>
                  <th style={thStyle}>Produto vinculado</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Vínculo</th>
                </tr>
              </thead>
              <tbody>
                {d.itens.map((it) => (
                  <tr key={it.id} style={{ borderBottom: '1px solid var(--bd-1)' }}>
                    <td style={tdStyle}>
                      <div style={{ color: 'var(--fg-0)' }}>{it.descricaoNota}</div>
                      <div style={{ fontSize: 12, color: 'var(--fg-3)' }}>{Number(it.quantidade)} {it.unidade ?? ''}</div>
                    </td>
                    <td style={tdStyle} className="tabular">{Number(it.quantidade)}</td>
                    <td style={tdStyle} className="tabular">{brl(it.valorUnitario)}</td>
                    <td style={tdStyle}>
                      {lancado ? (
                        <span>{it.produtoNomeSnapshot ?? (it.statusVinculo === 'ignorado' ? '— (ignorado)' : '—')}</span>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, maxWidth: 300 }}>
                          <select
                            value={it.produtoId ?? (it.statusVinculo === 'ignorado' ? '__ignorar__' : '')}
                            onChange={(e) => {
                              const v = e.target.value;
                              if (v === '__ignorar__') vincular.mutate({ itemId: it.id, statusVinculo: 'ignorado' });
                              else if (v) vincular.mutate({ itemId: it.id, produtoId: v });
                              else vincular.mutate({ itemId: it.id, statusVinculo: 'pendente' });
                            }}
                            style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--bd-1)', background: 'var(--bg-0)', color: 'var(--fg-0)', fontSize: 14 }}
                          >
                            <option value="">Selecione um produto…</option>
                            <option value="__ignorar__">⊘ Ignorar (não controlar estoque)</option>
                            {(produtos.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                          </select>
                          <button
                            onClick={() => setCriarPara(it)}
                            style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 5, background: 'transparent', border: 'none', color: 'var(--accent)', fontSize: 13, fontWeight: 600, cursor: 'pointer', padding: 0 }}
                          >
                            <Icons.plus size={12} /> Criar produto
                          </button>
                        </div>
                      )}
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      <Badge tone={VINC_TONE[it.statusVinculo] ?? 'neutral'}>
                        {it.statusVinculo}{it.confianca != null && it.statusVinculo !== 'ignorado' ? ` ${Math.round(Number(it.confianca))}%` : ''}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!lancado && pendentes > 0 && (
            <div style={{ fontSize: 14, color: 'var(--warning)' }}>
              {pendentes} item(ns) ainda precisam ser vinculados a um produto ou ignorados antes de aprovar.
            </div>
          )}
          {erro && <div style={{ background: 'var(--danger-soft)', color: 'var(--danger)', padding: '8px 10px', borderRadius: 7, fontSize: 14 }}>{erro}</div>}

          {!lancado && (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button onClick={onClose}>Fechar</Button>
              <Button
                variant="primary"
                icon={<Icons.check size={13} />}
                disabled={!podeAprovar || aprovar.isPending}
                onClick={() => { setErro(null); aprovar.mutate(); }}
              >
                {aprovar.isPending ? 'Lançando…' : 'Aprovar e lançar'}
              </Button>
            </div>
          )}
        </div>
      )}

      {criarPara && (
        <CriarProdutoNF
          item={criarPara}
          empresaId={empresaId}
          onClose={() => setCriarPara(null)}
          onCriado={() => { setCriarPara(null); invalidar(); qc.invalidateQueries({ queryKey: ['compras', 'produtos-opt'] }); }}
        />
      )}
    </Modal>
  );
}

/* ─── Modal: criar produto da nota (pré-preenchido) sem sair da tela ───────── */
function CriarProdutoNF({ item, empresaId, onClose, onCriado }: { item: ItemDoc; empresaId: string; onClose: () => void; onCriado: () => void }) {
  const { grupo, refetch } = useGrupo();
  const tipos = (grupo?.tiposEstoque ?? []).filter((t) => t.ativo);
  const [nome, setNome] = useState(item.descricaoNota);
  const [tipoEstoque, setTipoEstoque] = useState(tipos[0]?.slug ?? '');
  const [categoria, setCategoria] = useState('Geral');
  const [unidade, setUnidade] = useState(item.unidade ?? 'UN');
  const [custo, setCusto] = useState(String(Number(item.valorUnitario)));
  const [minimo, setMinimo] = useState('0');
  const [marca, setMarca] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [criandoTipo, setCriandoTipo] = useState(false);
  const [novoTipoNome, setNovoTipoNome] = useState('');

  // Cria um Tipo de Estoque NOVO sem sair do wizard (multi-segmento: Vestuário, Eletrônicos…).
  const criarTipo = useMutation({
    mutationFn: async (nomeTipo: string) => {
      const slug = nomeTipo.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
      return (await api.post('/admin/tipos-estoque', { nome: nomeTipo.trim(), slug })).data as { slug: string };
    },
    onSuccess: (t) => { refetch(); setTipoEstoque(t.slug); setCriandoTipo(false); setNovoTipoNome(''); setErro(null); },
    onError: (e: unknown) => setErro((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Não foi possível criar o tipo de estoque.'),
  });

  const criar = useMutation({
    mutationFn: async () =>
      (await api.post(`/compras/itens/${item.id}/criar-produto`, {
        empresaId,
        nome: nome.trim(),
        tipoEstoque,
        categoria: categoria.trim() || 'Geral',
        custoUnitario: Number(custo.replace(',', '.')) || 0,
        unidadeMedida: unidade.trim() || null,
        quantidadeMinima: Number(minimo.replace(',', '.')) || 0,
        marca: marca.trim() || null,
        gtin: item.gtin ?? null,
        sku: item.codigoFornecedor ?? null,
      })).data,
    onSuccess: onCriado,
    onError: (e: unknown) => setErro((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Não foi possível criar o produto.'),
  });

  const submeter = () => {
    setErro(null);
    if (nome.trim().length < 2) return setErro('Informe o nome do produto.');
    if (!tipoEstoque) return setErro('Escolha onde o item será armazenado.');
    criar.mutate();
  };

  return (
    <Modal open onClose={onClose} title="Novo produto" subtitle="Dados já preenchidos pela nota — só confira e salve" width={460}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Campo label="Nome"><Input value={nome} onChange={(e) => setNome(e.target.value)} style={{ width: '100%' }} /></Campo>

        <Campo label="Onde esse item será armazenado?">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {tipos.map((t) => (
              <button
                key={t.slug}
                onClick={() => setTipoEstoque(t.slug)}
                style={{
                  padding: '7px 12px', borderRadius: 8, fontSize: 14, cursor: 'pointer',
                  border: `1px solid ${tipoEstoque === t.slug ? 'var(--accent)' : 'var(--bd-1)'}`,
                  background: tipoEstoque === t.slug ? 'var(--accent-soft)' : 'var(--bg-0)',
                  color: tipoEstoque === t.slug ? 'var(--accent)' : 'var(--fg-1)', fontWeight: tipoEstoque === t.slug ? 600 : 400,
                }}
              >
                {t.nome}
              </button>
            ))}
            {!criandoTipo && (
              <button
                onClick={() => { setCriandoTipo(true); setErro(null); }}
                style={{ padding: '7px 12px', borderRadius: 8, fontSize: 14, cursor: 'pointer', border: '1px dashed var(--accent)', background: 'transparent', color: 'var(--accent)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}
              >
                <Icons.plus size={12} /> Novo tipo
              </button>
            )}
          </div>
          {criandoTipo && (
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <Input value={novoTipoNome} onChange={(e) => setNovoTipoNome(e.target.value)} placeholder="Nome do tipo (ex.: Vestuário, Eletrônicos)" style={{ flex: 1 }} />
              <Button variant="primary" size="sm" disabled={criarTipo.isPending || novoTipoNome.trim().length < 2} onClick={() => criarTipo.mutate(novoTipoNome)}>{criarTipo.isPending ? 'Criando…' : 'Criar'}</Button>
              <Button size="sm" onClick={() => { setCriandoTipo(false); setNovoTipoNome(''); }}>Cancelar</Button>
            </div>
          )}
          {tipos.length === 0 && !criandoTipo && <div style={{ fontSize: 13, color: 'var(--fg-3)', marginTop: 4 }}>Nenhum tipo ainda — clique em “+ Novo tipo”.</div>}
        </Campo>

        <div style={{ display: 'flex', gap: 10 }}>
          <Campo label="Categoria" style={{ flex: 1 }}><Input value={categoria} onChange={(e) => setCategoria(e.target.value)} style={{ width: '100%' }} /></Campo>
          <Campo label="Unidade" style={{ width: 90 }}><Input value={unidade} onChange={(e) => setUnidade(e.target.value)} style={{ width: '100%' }} /></Campo>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Campo label="Custo unitário (R$)" style={{ flex: 1 }}><Input inputMode="decimal" value={custo} onChange={(e) => setCusto(e.target.value)} style={{ width: '100%' }} /></Campo>
          <Campo label="Estoque mínimo" style={{ flex: 1 }}><Input inputMode="decimal" value={minimo} onChange={(e) => setMinimo(e.target.value)} style={{ width: '100%' }} /></Campo>
        </div>
        <Campo label="Marca (opcional)"><Input value={marca} onChange={(e) => setMarca(e.target.value)} placeholder="—" style={{ width: '100%' }} /></Campo>

        {item.gtin && <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>Código de barras da nota: <span className="mono">{item.gtin}</span> (será gravado no produto)</div>}
        {erro && <div style={{ background: 'var(--danger-soft)', color: 'var(--danger)', padding: '8px 10px', borderRadius: 7, fontSize: 14 }}>{erro}</div>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" icon={<Icons.check size={13} />} disabled={criar.isPending} onClick={submeter}>
            {criar.isPending ? 'Criando…' : 'Criar e vincular'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function Campo({ label, children, style }: { label: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, ...style }}>
      <label style={{ fontSize: 13, color: 'var(--fg-3)', fontWeight: 600 }}>{label}</label>
      {children}
    </div>
  );
}

/* ─── Cadastro manual (com ou sem chave) ───────────────────────────────────
 *
 * O backend já tinha `POST /compras/documentos/manual`, mas nenhuma tela o usava:
 * a UI prometia "cadastre manualmente" e não havia onde. Quando vem da chave, o
 * cabeçalho da nota chega pronto — resta digitar os ITENS, que é o único dado que
 * nem a chave nem o QR carregam.
 */
interface LinhaManual { descricaoNota: string; quantidade: string; unidade: string; valorUnitario: string }

const LINHA_VAZIA: LinhaManual = { descricaoNota: '', quantidade: '', unidade: '', valorUnitario: '' };

function FormularioManual({
  empresaId, prefill, onCancelar, onCriado, onErro,
}: {
  empresaId: string;
  prefill: IdentificacaoChave | null;
  onCancelar: () => void;
  onCriado: (id: string) => void;
  onErro: (e: string | null) => void;
}) {
  const [fornecedorNome, setFornecedorNome] = useState('');
  const [fornecedorCnpj, setFornecedorCnpj] = useState(prefill?.emitenteCnpj ?? '');
  const [numeroNota, setNumeroNota] = useState(prefill?.numero ?? '');
  const [serie, setSerie] = useState(prefill?.serie ?? '');
  const [linhas, setLinhas] = useState<LinhaManual[]>([{ ...LINHA_VAZIA }]);

  const num = (v: string) => Number(v.replace(',', '.')) || 0;
  const total = linhas.reduce((s, l) => s + num(l.quantidade) * num(l.valorUnitario), 0);
  const validas = linhas.filter((l) => l.descricaoNota.trim() && num(l.quantidade) > 0);
  const podeGravar = fornecedorNome.trim().length >= 2 && validas.length > 0;

  const gravar = useMutation({
    mutationFn: async () =>
      (await api.post<{ id: string }>('/compras/documentos/manual', {
        empresaId,
        fornecedorNome: fornecedorNome.trim(),
        fornecedorCnpj: fornecedorCnpj.replace(/\D/g, '') || null,
        numeroNota: numeroNota || null,
        serie: serie || null,
        chaveNfe: prefill?.chave ?? null,
        itens: validas.map((l) => ({
          descricaoNota: l.descricaoNota.trim(),
          quantidade: num(l.quantidade),
          unidade: l.unidade || null,
          valorUnitario: num(l.valorUnitario),
        })),
      })).data,
    onSuccess: (d) => onCriado(d.id),
    onError: (e: unknown) =>
      onErro((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Falha ao gravar.'),
  });

  const editar = (i: number, patch: Partial<LinhaManual>) =>
    setLinhas((ls) => ls.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {prefill && (
        <div style={{ background: 'var(--success-soft)', color: 'var(--success)', padding: '8px 10px', borderRadius: 7, fontSize: 13 }}>
          Cabeçalho preenchido pela chave — confira o fornecedor e digite os itens.
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10 }}>
        <Campo label="Fornecedor">
          <Input value={fornecedorNome} onChange={(e) => setFornecedorNome(e.target.value)} placeholder="Razão social" style={{ width: '100%' }} />
        </Campo>
        <Campo label="CNPJ">
          <Input value={fornecedorCnpj} onChange={(e) => setFornecedorCnpj(e.target.value)} placeholder="só dígitos" style={{ width: '100%' }} />
        </Campo>
        <Campo label="Nota nº">
          <Input value={numeroNota} onChange={(e) => setNumeroNota(e.target.value)} style={{ width: '100%' }} />
        </Campo>
        <Campo label="Série">
          <Input value={serie} onChange={(e) => setSerie(e.target.value)} style={{ width: '100%' }} />
        </Campo>
      </div>

      <div>
        <div style={{ fontSize: 13, color: 'var(--fg-3)', fontWeight: 600, marginBottom: 6 }}>Itens da nota</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {linhas.map((l, i) => (
            <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 2fr) 68px 62px 84px 30px', gap: 6, alignItems: 'center' }}>
              <Input value={l.descricaoNota} onChange={(e) => editar(i, { descricaoNota: e.target.value })} placeholder="Descrição como está na nota" style={{ width: '100%' }} />
              <Input value={l.quantidade} onChange={(e) => editar(i, { quantidade: e.target.value })} placeholder="Qtd" inputMode="decimal" style={{ width: '100%' }} />
              <Input value={l.unidade} onChange={(e) => editar(i, { unidade: e.target.value })} placeholder="UN" style={{ width: '100%' }} />
              <Input value={l.valorUnitario} onChange={(e) => editar(i, { valorUnitario: e.target.value })} placeholder="Unitário" inputMode="decimal" style={{ width: '100%' }} />
              <Button
                size="iconSm"
                variant="ghost"
                title="Remover item"
                onClick={() => setLinhas((ls) => (ls.length === 1 ? [{ ...LINHA_VAZIA }] : ls.filter((_, idx) => idx !== i)))}
              >
                <Icons.trash size={13} />
              </Button>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, flexWrap: 'wrap', gap: 8 }}>
          <Button size="sm" icon={<Icons.plus size={13} />} onClick={() => setLinhas((ls) => [...ls, { ...LINHA_VAZIA }])}>
            Adicionar item
          </Button>
          <div style={{ fontSize: 14, color: 'var(--fg-2)' }}>
            Total: <strong className="mono tabular" style={{ color: 'var(--fg-0)' }}>{formatarMoeda(total)}</strong>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
        <Button onClick={onCancelar}>Cancelar</Button>
        <Button variant="primary" disabled={!podeGravar || gravar.isPending} onClick={() => { onErro(null); gravar.mutate(); }}>
          {gravar.isPending ? 'Gravando…' : 'Gravar documento'}
        </Button>
      </div>
    </div>
  );
}
