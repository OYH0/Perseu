import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Paginated } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { useGrupo } from '../grupo/GrupoContext';
import { Badge, Button, Card, Input, PageHeader, thStyle, tdStyle } from '../ui/primitives';
import { Modal } from '../ui/Modal';
import { Icons } from '../ui/icons';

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
  const { empresaSelecionada } = useAuth();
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
        actions={<Button variant="primary" icon={<Icons.plus size={13} />} onClick={() => setAbrirEnvio(true)}>Receber documento</Button>}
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
                <td style={{ ...tdStyle, textAlign: 'right' }}><Button size="sm">Abrir</Button></td>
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
function EnvioDocumento({ empresaId, onClose, onCriado }: { empresaId: string; onClose: () => void; onCriado: (id: string) => void }) {
  const [xml, setXml] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const enviar = useMutation({
    mutationFn: async () => (await api.post('/compras/documentos/xml', { xml, empresaId })).data,
    onSuccess: (doc: { id: string }) => onCriado(doc.id),
    onError: (e: unknown) => setErro((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Falha ao processar o documento.'),
  });

  async function lerArquivo(file: File | undefined) {
    if (!file) return;
    setErro(null);
    setXml(await file.text());
  }

  return (
    <Modal open onClose={onClose} title="Receber documento de compra" subtitle="XML da NF-e — o sistema lê fornecedor, itens, valores e parcelas" width={560}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <label style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '20px 16px', border: '1.5px dashed var(--bd-2)', borderRadius: 8, background: 'var(--bg-0)', cursor: 'pointer', textAlign: 'center' }}>
          <Icons.download size={20} />
          <span style={{ fontSize: 12.5, fontWeight: 500 }}>Selecionar arquivo XML da NF-e</span>
          <span style={{ fontSize: 11, color: 'var(--fg-3)' }}>ou cole o conteúdo abaixo</span>
          <input type="file" accept=".xml,text/xml,application/xml" style={{ display: 'none' }} onChange={(e) => lerArquivo(e.target.files?.[0])} />
        </label>
        <textarea
          value={xml}
          onChange={(e) => setXml(e.target.value)}
          rows={6}
          placeholder="<?xml version=&quot;1.0&quot;?> … cole aqui o XML da nota"
          style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid var(--bd-1)', background: 'var(--bg-0)', color: 'var(--fg-0)', fontSize: 12, fontFamily: 'var(--mono, monospace)', resize: 'vertical' }}
        />
        <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>
          PDF/foto e WhatsApp chegam na próxima fase (extração por IA). Por ora, XML da NF-e ou cadastro manual.
        </div>
        {erro && <div style={{ background: 'var(--danger-soft)', color: 'var(--danger)', padding: '8px 10px', borderRadius: 7, fontSize: 12 }}>{erro}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={xml.trim().length < 40 || enviar.isPending} onClick={() => { setErro(null); enviar.mutate(); }}>
            {enviar.isPending ? 'Processando…' : 'Processar documento'}
          </Button>
        </div>
      </div>
    </Modal>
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
        <div style={{ color: 'var(--fg-3)', fontSize: 12.5 }}>Carregando…</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {lancado && <RastreabilidadeTimeline rastro={rastro.data} />}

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
                      <div style={{ fontSize: 10.5, color: 'var(--fg-3)' }}>{Number(it.quantidade)} {it.unidade ?? ''}</div>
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
                            style={{ width: '100%', padding: '6px 8px', borderRadius: 6, border: '1px solid var(--bd-1)', background: 'var(--bg-0)', color: 'var(--fg-0)', fontSize: 12.5 }}
                          >
                            <option value="">Selecione um produto…</option>
                            <option value="__ignorar__">⊘ Ignorar (não controlar estoque)</option>
                            {(produtos.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                          </select>
                          <button
                            onClick={() => setCriarPara(it)}
                            style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 5, background: 'transparent', border: 'none', color: 'var(--accent)', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', padding: 0 }}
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
            <div style={{ fontSize: 12, color: 'var(--warning)' }}>
              {pendentes} item(ns) ainda precisam ser vinculados a um produto ou ignorados antes de aprovar.
            </div>
          )}
          {erro && <div style={{ background: 'var(--danger-soft)', color: 'var(--danger)', padding: '8px 10px', borderRadius: 7, fontSize: 12 }}>{erro}</div>}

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
                  padding: '7px 12px', borderRadius: 8, fontSize: 12.5, cursor: 'pointer',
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
                style={{ padding: '7px 12px', borderRadius: 8, fontSize: 12.5, cursor: 'pointer', border: '1px dashed var(--accent)', background: 'transparent', color: 'var(--accent)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}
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
          {tipos.length === 0 && !criandoTipo && <div style={{ fontSize: 11.5, color: 'var(--fg-3)', marginTop: 4 }}>Nenhum tipo ainda — clique em “+ Novo tipo”.</div>}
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

        {item.gtin && <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>Código de barras da nota: <span className="mono">{item.gtin}</span> (será gravado no produto)</div>}
        {erro && <div style={{ background: 'var(--danger-soft)', color: 'var(--danger)', padding: '8px 10px', borderRadius: 7, fontSize: 12 }}>{erro}</div>}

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

/* ─── Timeline de rastreabilidade (Documento Único de Origem) ───────────────── */
function RastreabilidadeTimeline({ rastro }: { rastro?: RastroResp }) {
  if (!rastro) return <div style={{ color: 'var(--fg-3)', fontSize: 12 }}>Carregando rastreabilidade…</div>;
  return (
    <div style={{ border: '1px solid var(--bd-1)', borderRadius: 8, padding: 14, background: 'var(--bg-0)' }}>
      <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 12 }}>
        Rastreabilidade — uma origem, tudo nasce dela
      </div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {rastro.etapas.map((e, i) => (
          <div key={e.etapa} style={{ display: 'flex', gap: 11, alignItems: 'stretch' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <span style={{ width: 22, height: 22, borderRadius: 11, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: e.ok ? 'var(--success)' : 'var(--bg-2)', color: e.ok ? 'var(--bg-0)' : 'var(--fg-3)', flexShrink: 0 }}>
                {e.ok ? <Icons.check size={13} /> : <Icons.x size={11} />}
              </span>
              {i < rastro.etapas.length - 1 && <span style={{ width: 2, flex: 1, minHeight: 16, background: e.ok ? 'var(--success)' : 'var(--bd-1)' }} />}
            </div>
            <div style={{ paddingBottom: i < rastro.etapas.length - 1 ? 12 : 0 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg-0)' }}>{e.etapa}</div>
              <div style={{ fontSize: 12, color: 'var(--fg-2)' }}>{e.detalhe}</div>
            </div>
          </div>
        ))}
      </div>

      {rastro.movimentacoes.length > 0 && (
        <DerivadosLista titulo="Entradas de estoque geradas" itens={rastro.movimentacoes.map((m) => ({ k: m.id, esq: m.produto, dir: `${m.quantidade} · custo ${brl(m.custoUnitario)}` }))} />
      )}
      {rastro.despesas.length > 0 && (
        <DerivadosLista titulo="Contas a pagar geradas" itens={rastro.despesas.map((dp) => ({ k: dp.id, esq: dp.descricao, dir: `${brl(dp.valor)} · ${dp.status} · vence ${dt(dp.dataVencimento)}` }))} />
      )}
    </div>
  );
}

function DerivadosLista({ titulo, itens }: { titulo: string; itens: { k: string; esq: string; dir: string }[] }) {
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 5 }}>{titulo}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {itens.map((it) => (
          <div key={it.k} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12, padding: '6px 10px', background: 'var(--bg-1)', border: '1px solid var(--bd-1)', borderRadius: 6 }}>
            <span style={{ color: 'var(--fg-1)' }}>{it.esq}</span>
            <span className="tabular" style={{ color: 'var(--fg-2)', whiteSpace: 'nowrap' }}>{it.dir}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Campo({ label, children, style }: { label: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, ...style }}>
      <label style={{ fontSize: 11, color: 'var(--fg-3)', fontWeight: 600 }}>{label}</label>
      {children}
    </div>
  );
}
