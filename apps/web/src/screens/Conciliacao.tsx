import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, KPI, PageHeader, Select } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

interface ContaBancaria { id: string; nome: string; banco?: string | null }
interface Sugestao { vinculoTipo: string; vinculoId: string; label: string; descricao: string; valor: number; data: string; score: number; valorExato: boolean; diffDias: number }
interface Transacao { id: string; data: string; valor: number; tipo: 'credito' | 'debito'; descricao: string; documento?: string | null; status: string; sugestoes: Sugestao[] }
interface ListaResp { transacoes: Transacao[]; resumo: { total: number; pendentes: number; conciliadas: number; ignoradas: number } }
interface AutoResumo { conciliaveis: number; ambiguas: number; semMatch: number }
interface AutoExec { previstas: number; executadas: number; ignoradas: number; ambiguas: number; semMatch: number }
type AutoPreview = AutoResumo & { geradoEm: number };

const STATUS_OPC = ['pendente', 'conciliada', 'ignorada', 'todas'];

export function Conciliacao({ embutido }: { embutido?: boolean } = {}) {
  const { empresaSelecionada, podeAcao } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const podeCriar = podeAcao('financeiro', 'criar');
  const podeEditar = podeAcao('financeiro', 'editar');
  const qc = useQueryClient();
  const [status, setStatus] = useState('pendente');
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; texto: string } | null>(null);

  const contasQ = useQuery({
    queryKey: ['conc-contas', empresaId],
    queryFn: async () => (await api.get<ContaBancaria[]>('/financeiro/conciliacao/contas', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });

  const listaQ = useQuery({
    queryKey: ['conc-transacoes', empresaId, status],
    queryFn: async () =>
      (await api.get<ListaResp>('/financeiro/conciliacao/transacoes', {
        params: { empresaId, status: status === 'todas' ? undefined : status },
      })).data,
    enabled: !!empresaId,
  });

  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ['conc-transacoes'] });
    qc.invalidateQueries({ queryKey: ['conc-contas'] });
  };

  const acaoMut = useMutation({
    mutationFn: async ({ id, acao, body }: { id: string; acao: string; body?: unknown }) =>
      (await api.post(`/financeiro/conciliacao/transacoes/${id}/${acao}`, body ?? {})).data,
    onSuccess: () => invalidar(),
    onError: (e: { response?: { data?: { error?: string } } }) => setFeedback({ tone: 'danger', texto: e.response?.data?.error ?? 'Falha na operação' }),
  });

  // Auto-conciliação: preview (dry-run) abre o modal; executar grava só os inequívocos.
  const [autoPreview, setAutoPreview] = useState<AutoPreview | null>(null);
  const previewMut = useMutation({
    mutationFn: async () => (await api.post<AutoResumo>('/financeiro/conciliacao/auto/preview', { empresaId })).data,
    onSuccess: (d) => setAutoPreview({ ...d, geradoEm: Date.now() }),
    onError: (e: { response?: { data?: { error?: string } } }) => setFeedback({ tone: 'danger', texto: e.response?.data?.error ?? 'Falha ao gerar prévia' }),
  });
  const execMut = useMutation({
    mutationFn: async () => (await api.post<AutoExec>('/financeiro/conciliacao/auto', { empresaId })).data,
    onSuccess: (d) => {
      setAutoPreview(null);
      invalidar();
      const divergiu = d.ignoradas > 0;
      setFeedback({
        tone: divergiu ? 'danger' : 'success',
        texto: divergiu
          ? `${d.executadas} de ${d.previstas} conciliadas — ${d.ignoradas} mudaram de estado durante a execução. Revise as restantes.`
          : `${d.executadas} transação(ões) conciliada(s) · ${d.ambiguas} ambígua(s) · ${d.semMatch} sem correspondência.`,
      });
    },
    onError: (e: { response?: { data?: { error?: string } } }) => setFeedback({ tone: 'danger', texto: e.response?.data?.error ?? 'Falha ao executar' }),
  });

  const resumo = listaQ.data?.resumo;

  return (
    <div className="fade-in">
      <PageHeader compacto={embutido}
        icon={<Icons.activity size={19} />}
        title="Conciliação Bancária"
        subtitle={`${empresaSelecionada?.nome ?? 'Empresa'} · importe o extrato (OFX/CSV) e concilie com os lançamentos`}
      />

      {feedback && (
        <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 6, fontSize: 12.5, background: feedback.tone === 'success' ? 'var(--success-soft)' : 'var(--danger-soft)', color: feedback.tone === 'success' ? 'var(--success)' : 'var(--danger)' }}>
          {feedback.texto}
        </div>
      )}

      {podeCriar && (
        <ImportarCard
          empresaId={empresaId}
          contas={contasQ.data ?? []}
          onResultado={(msg, tone) => { setFeedback({ tone, texto: msg }); invalidar(); }}
          onNovaConta={() => contasQ.refetch()}
        />
      )}

      {resumo && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, margin: '12px 0' }}>
          <KPI label="Transações" value={String(resumo.total)} icon={<Icons.layers size={13} />} tone="info" />
          <KPI label="Pendentes" value={String(resumo.pendentes)} icon={<Icons.bell size={13} />} tone={resumo.pendentes > 0 ? 'warning' : 'neutral'} />
          <KPI label="Conciliadas" value={String(resumo.conciliadas)} icon={<Icons.check size={13} />} tone="success" />
          <KPI label="Ignoradas" value={String(resumo.ignoradas)} icon={<Icons.x size={13} />} tone="neutral" />
        </div>
      )}

      <Card padding={0}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: '1px solid var(--bd-1)' }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Transações</span>
          <div style={{ flex: 1 }} />
          {podeEditar && (
            <Button
              icon={<Icons.activity size={13} />}
              onClick={() => previewMut.mutate()}
              disabled={previewMut.isPending || !(resumo && resumo.pendentes > 0)}
            >
              {previewMut.isPending ? 'Analisando…' : 'Conciliar automaticamente'}
            </Button>
          )}
          <Select value={status} options={STATUS_OPC} onChange={setStatus} />
        </div>

        {listaQ.isLoading ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--fg-3)' }}>Carregando…</div>
        ) : (listaQ.data?.transacoes.length ?? 0) === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--fg-3)', fontSize: 12.5 }}>
            Nenhuma transação. Importe um extrato OFX ou CSV acima.
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--bd-1)', color: 'var(--fg-3)', fontSize: 11, textTransform: 'uppercase' }}>
                <th style={th}>Data</th>
                <th style={th}>Descrição</th>
                <th style={{ ...th, textAlign: 'right' }}>Valor</th>
                <th style={th}>Conciliação</th>
                <th style={{ ...th, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {listaQ.data!.transacoes.map((t) => (
                <LinhaTransacao key={t.id} t={t} podeEditar={podeEditar} onAcao={(acao, body) => acaoMut.mutate({ id: t.id, acao, body })} ocupado={acaoMut.isPending} />
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {autoPreview && (
        <AutoConciliarModal
          preview={autoPreview}
          executando={execMut.isPending}
          onCancel={() => setAutoPreview(null)}
          onExecutar={() => execMut.mutate()}
        />
      )}
    </div>
  );
}

/** Modal de confirmação da auto-conciliação. Mostra a prévia (== execução) e o tempo decorrido. */
function AutoConciliarModal({ preview, executando, onCancel, onExecutar }: {
  preview: AutoPreview; executando: boolean; onCancel: () => void; onExecutar: () => void;
}) {
  const [segundos, setSegundos] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSegundos(Math.round((Date.now() - preview.geradoEm) / 1000)), 1000);
    return () => clearInterval(t);
  }, [preview.geradoEm]);

  const linha = (n: number, label: string, cor: string) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '6px 0' }}>
      <span style={{ fontSize: 12.5, color: 'var(--fg-1)' }}>{label}</span>
      <span className="mono tabular" style={{ fontSize: 18, fontWeight: 700, color: cor }}>{n}</span>
    </div>
  );

  return (
    <div onClick={onCancel} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-1)', border: '1px solid var(--bd-1)', borderRadius: 10, width: 420, maxWidth: '92vw', padding: 22 }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 700 }}>Conciliação automática</h3>
        <p style={{ margin: '0 0 14px', fontSize: 11.5, color: 'var(--fg-3)' }}>
          Prévia gerada há {segundos}s · {preview.conciliaveis} {preview.conciliaveis === 1 ? 'operação será conciliada' : 'operações serão conciliadas'}
        </p>

        <div style={{ borderTop: '1px solid var(--bd-1)', borderBottom: '1px solid var(--bd-1)', padding: '6px 0', margin: '0 0 14px' }}>
          {linha(preview.conciliaveis, 'Conciliáveis (correspondência única e segura)', 'var(--success)')}
          {linha(preview.ambiguas, 'Ambíguas (mais de um lançamento possível)', 'var(--warning)')}
          {linha(preview.semMatch, 'Sem correspondência', 'var(--fg-2)')}
        </div>

        <p style={{ margin: '0 0 16px', fontSize: 11.5, color: 'var(--fg-3)', lineHeight: 1.5 }}>
          Somente transações com correspondência <strong>única e segura</strong> serão conciliadas automaticamente.
          Ambíguas e sem correspondência permanecem para análise manual.
        </p>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <Button variant="ghost" onClick={onCancel} disabled={executando}>Cancelar</Button>
          <Button variant="primary" onClick={onExecutar} disabled={executando || preview.conciliaveis === 0}>
            {executando ? 'Executando…' : `Executar (${preview.conciliaveis})`}
          </Button>
        </div>
      </div>
    </div>
  );
}

const th: React.CSSProperties = { padding: '9px 16px', textAlign: 'left', fontWeight: 600 };
const td: React.CSSProperties = { padding: '10px 16px', borderBottom: '1px solid var(--bd-1)', verticalAlign: 'top' };

function dataBR(iso: string): string {
  return new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function LinhaTransacao({ t, podeEditar, onAcao, ocupado }: { t: Transacao; podeEditar: boolean; onAcao: (acao: string, body?: unknown) => void; ocupado: boolean }) {
  const cor = t.valor >= 0 ? 'var(--success)' : 'var(--danger)';
  const melhor = t.sugestoes[0];
  return (
    <tr>
      <td style={td}><span className="mono tabular" style={{ color: 'var(--fg-2)' }}>{dataBR(t.data)}</span></td>
      <td style={td}>
        <div style={{ color: 'var(--fg-0)' }}>{t.descricao}</div>
        {t.documento && <div style={{ fontSize: 11, color: 'var(--fg-3)' }}>doc {t.documento}</div>}
      </td>
      <td style={{ ...td, textAlign: 'right' }}>
        <span className="mono tabular" style={{ fontWeight: 600, color: cor }}>{formatarMoeda(t.valor)}</span>
      </td>
      <td style={td}>
        {t.status === 'conciliada' ? (
          <Badge tone="success" dot>Conciliada</Badge>
        ) : t.status === 'ignorada' ? (
          <Badge tone="neutral">Ignorada</Badge>
        ) : melhor ? (
          <div style={{ fontSize: 11.5 }}>
            <Badge tone={melhor.valorExato ? 'success' : 'warning'}>{melhor.label}</Badge>{' '}
            <span style={{ color: 'var(--fg-1)' }}>{melhor.descricao}</span>
            <div style={{ color: 'var(--fg-3)', fontSize: 11, marginTop: 2 }}>
              {formatarMoeda(melhor.valor)} · {dataBR(melhor.data)} · {melhor.valorExato ? 'valor exato' : 'valor aprox.'}{melhor.diffDias === 0 ? '' : ` · ${melhor.diffDias}d`}
            </div>
          </div>
        ) : (
          <span style={{ color: 'var(--fg-3)', fontSize: 11.5 }}>sem sugestão</span>
        )}
      </td>
      <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
        {!podeEditar ? (
          <span style={{ color: 'var(--fg-3)', fontSize: 11.5 }}>—</span>
        ) : t.status === 'pendente' ? (
          <>
            {melhor && (
              <Button variant="primary" onClick={() => onAcao('conciliar', { vinculoTipo: melhor.vinculoTipo, vinculoId: melhor.vinculoId })} disabled={ocupado} style={{ marginRight: 6 }}>
                Conciliar
              </Button>
            )}
            <Button variant="ghost" onClick={() => onAcao('ignorar')} disabled={ocupado}>Ignorar</Button>
          </>
        ) : (
          <Button variant="ghost" onClick={() => onAcao('desfazer')} disabled={ocupado}>Desfazer</Button>
        )}
      </td>
    </tr>
  );
}

// ── Card de importação (OFX direto; CSV com mapeamento de colunas) ──
function ImportarCard({ empresaId, contas, onResultado, onNovaConta }: {
  empresaId: string; contas: ContaBancaria[];
  onResultado: (msg: string, tone: 'success' | 'danger') => void; onNovaConta: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<{ nome: string; conteudo: string; origem: 'ofx' | 'csv' } | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapa, setMapa] = useState<{ data: string; valor: string; descricao: string }>({ data: '', valor: '', descricao: '' });
  const [contaId, setContaId] = useState('');
  const [importando, setImportando] = useState(false);

  const opcoesConta = useMemo(() => ['', ...contas.map((c) => c.id)], [contas]);
  const nomeConta = (id: string) => (id ? (contas.find((c) => c.id === id)?.nome ?? id) : 'Auto (do arquivo) / nova');

  function aoSelecionar(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const conteudo = String(reader.result ?? '');
      const ehOfx = /\.ofx$/i.test(file.name) || /<OFX>/i.test(conteudo);
      const origem = ehOfx ? 'ofx' : 'csv';
      setArquivo({ nome: file.name, conteudo, origem });
      if (origem === 'csv') {
        const primeira = conteudo.split(/\r?\n/)[0] ?? '';
        const delim = primeira.includes(';') ? ';' : primeira.includes('\t') ? '\t' : ',';
        const cols = primeira.split(delim).map((c) => c.trim().replace(/^"|"$/g, ''));
        setHeaders(cols);
        const acha = (...alvos: string[]) => cols.find((c) => alvos.some((a) => c.toLowerCase().includes(a))) ?? cols[0] ?? '';
        setMapa({ data: acha('data'), valor: acha('valor', 'montante'), descricao: acha('hist', 'descr', 'memo', 'lanç') });
      } else {
        setHeaders([]);
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  async function importar() {
    if (!arquivo) return;
    setImportando(true);
    try {
      const body: Record<string, unknown> = { empresaId, origem: arquivo.origem, conteudo: arquivo.conteudo, nomeArquivo: arquivo.nome };
      if (contaId) body.contaBancariaId = contaId;
      if (arquivo.origem === 'csv') {
        if (!contaId) { onResultado('Selecione uma conta bancária para importar CSV.', 'danger'); setImportando(false); return; }
        body.mapeamento = mapa;
      }
      const { data } = await api.post('/financeiro/conciliacao/importar', body);
      if (data.jaImportado) onResultado('Este arquivo já havia sido importado nesta conta.', 'success');
      else onResultado(`Importado: ${data.criadas} nova(s), ${data.duplicadas} duplicada(s).`, 'success');
      setArquivo(null); setHeaders([]); if (inputRef.current) inputRef.current.value = '';
      onNovaConta();
    } catch (e) {
      const err = e as { response?: { data?: { error?: string } } };
      onResultado(err.response?.data?.error ?? 'Falha ao importar.', 'danger');
    } finally {
      setImportando(false);
    }
  }

  async function criarConta() {
    const nome = window.prompt('Nome da conta bancária (ex.: Itaú PJ):');
    if (!nome) return;
    try {
      const { data } = await api.post<ContaBancaria>('/financeiro/conciliacao/contas', { empresaId, nome });
      onNovaConta();
      setContaId(data.id);
    } catch {
      onResultado('Falha ao criar conta.', 'danger');
    }
  }

  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <input ref={inputRef} type="file" accept=".ofx,.csv,.txt" style={{ display: 'none' }}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) aoSelecionar(f); }} />
        <Button icon={<Icons.box size={13} />} onClick={() => inputRef.current?.click()}>
          {arquivo ? arquivo.nome : 'Escolher arquivo (OFX / CSV)'}
        </Button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, color: 'var(--fg-3)' }}>Conta:</span>
          <Select value={contaId} options={opcoesConta} onChange={setContaId} />
          <span style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>{nomeConta(contaId)}</span>
          <Button variant="ghost" onClick={criarConta}>+ Conta</Button>
        </div>

        {arquivo && (
          <Button variant="primary" onClick={importar} disabled={importando}>
            {importando ? 'Importando…' : `Importar ${arquivo.origem.toUpperCase()}`}
          </Button>
        )}
      </div>

      {arquivo?.origem === 'csv' && headers.length > 0 && (
        <div style={{ display: 'flex', gap: 16, marginTop: 12, flexWrap: 'wrap' }}>
          {(['data', 'valor', 'descricao'] as const).map((campo) => (
            <label key={campo} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: 'var(--fg-3)' }}>
              <span style={{ textTransform: 'capitalize' }}>{campo === 'descricao' ? 'Descrição' : campo}</span>
              <Select value={mapa[campo]} options={headers} onChange={(v) => setMapa((m) => ({ ...m, [campo]: v }))} />
            </label>
          ))}
          <div style={{ fontSize: 11, color: 'var(--fg-3)', alignSelf: 'flex-end', maxWidth: 220 }}>
            Mapeie as colunas do CSV. Valor negativo = débito; positivo = crédito.
          </div>
        </div>
      )}
    </Card>
  );
}
