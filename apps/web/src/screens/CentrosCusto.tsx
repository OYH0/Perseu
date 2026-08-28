import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Button, Card, KPI, PageHeader } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { usePeriodo, periodoParams } from '../periodo/PeriodoContext';
import { PeriodFilter } from '../ui/PeriodFilter';

interface CentroNode {
  centro: { id: string; paiId: string | null; nome: string; codigo: string | null; ativo: boolean };
  nivel: number;
  proprio: { despesas: number; receitas: number };
  total: { despesas: number; receitas: number };
  saldo: number;
  filhos: CentroNode[];
}
interface RollupResp {
  periodo: { tipo: string; inicio: string; fim: string };
  arvore: CentroNode[];
  semCentro: { despesas: number; receitas: number };
}

export function CentrosCusto({ embutido }: { embutido?: boolean } = {}) {
  const { empresaSelecionada, podeAcao } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const periodo = usePeriodo();
  const qc = useQueryClient();

  const rollupQ = useQuery({
    queryKey: ['centros-rollup', empresaId, periodo.modo, periodo.inicioISO, periodo.fimISO],
    queryFn: async () => (await api.get<RollupResp>('/financeiro/centros-custo/rollup', { params: { empresaId, ...periodoParams(periodo) } })).data,
    enabled: !!empresaId,
  });

  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ['centros-rollup'] });
    qc.invalidateQueries({ queryKey: ['centros-custo'] });
  };
  const erro = (e: unknown) => alert((e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Falha na operação');

  const criar = useMutation({
    mutationFn: async (b: { nome: string; paiId?: string }) => (await api.post('/financeiro/centros-custo', { empresaId, ...b })).data,
    onSuccess: invalidar, onError: erro,
  });
  const renomear = useMutation({
    mutationFn: async (b: { id: string; nome: string }) => (await api.put(`/financeiro/centros-custo/${b.id}`, { nome: b.nome })).data,
    onSuccess: invalidar, onError: erro,
  });
  const excluir = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/financeiro/centros-custo/${id}`)).data,
    onSuccess: invalidar, onError: erro,
  });

  const novoRaiz = () => { const nome = window.prompt('Nome do centro de custo (raiz):'); if (nome?.trim()) criar.mutate({ nome: nome.trim() }); };
  const novoFilho = (paiId: string) => { const nome = window.prompt('Nome do subcentro:'); if (nome?.trim()) criar.mutate({ nome: nome.trim(), paiId }); };
  const editarNome = (id: string, atual: string) => { const nome = window.prompt('Novo nome:', atual); if (nome?.trim() && nome.trim() !== atual) renomear.mutate({ id, nome: nome.trim() }); };
  const remover = (id: string, nome: string) => { if (window.confirm(`Excluir o centro "${nome}"?`)) excluir.mutate(id); };

  const linhas: CentroNode[] = [];
  const achatar = (nodes: CentroNode[]) => { for (const n of nodes) { linhas.push(n); achatar(n.filhos); } };
  if (rollupQ.data) achatar(rollupQ.data.arvore);

  const totalGeral = rollupQ.data
    ? {
        despesas: rollupQ.data.arvore.reduce((s, n) => s + n.total.despesas, 0) + rollupQ.data.semCentro.despesas,
        receitas: rollupQ.data.arvore.reduce((s, n) => s + n.total.receitas, 0) + rollupQ.data.semCentro.receitas,
      }
    : { despesas: 0, receitas: 0 };

  return (
    <div className="fade-in">
      <PageHeader compacto={embutido}
        icon={<Icons.layers size={19} />}
        title="Centros de Custo"
        subtitle={`${empresaSelecionada?.nome ?? 'Empresa'} · estrutura hierárquica e rollup por período`}
        actions={
          <>
            <PeriodFilter />
            {podeAcao('financeiro', 'criar') && <Button variant="primary" icon={<Icons.plus size={13} />} onClick={novoRaiz}>Novo centro</Button>}
          </>
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Despesas (todos os centros)" value={formatarMoeda(totalGeral.despesas)} icon={<Icons.trendingDown size={13} />} tone="danger" />
        <KPI label="Receitas (todos os centros)" value={formatarMoeda(totalGeral.receitas)} icon={<Icons.trending size={13} />} tone="success" />
        <KPI label="Saldo" value={formatarMoeda(totalGeral.receitas - totalGeral.despesas)} icon={<Icons.dollar size={13} />} tone={totalGeral.receitas - totalGeral.despesas >= 0 ? 'success' : 'danger'} />
      </div>

      <Card padding={0}>
        {rollupQ.isLoading ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--fg-3)' }}>Carregando…</div>
        ) : linhas.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--fg-3)', fontSize: 12.5 }}>
            Nenhum centro de custo. Crie a estrutura (ex.: Operações → Cozinha, Câmara Fria, Delivery).
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--bd-1)', color: 'var(--fg-3)', fontSize: 11, textTransform: 'uppercase' }}>
                <th style={{ ...th, textAlign: 'left' }}>Centro</th>
                <th style={th}>Despesas</th>
                <th style={th}>Receitas</th>
                <th style={th}>Saldo</th>
                <th style={{ ...th, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((n) => (
                <tr key={n.centro.id} style={{ borderBottom: '1px solid var(--bd-1)' }}>
                  <td style={{ ...td, paddingLeft: 16 + n.nivel * 22 }}>
                    {n.nivel > 0 && <span style={{ color: 'var(--fg-3)', marginRight: 6 }}>└</span>}
                    <span style={{ fontWeight: n.nivel === 0 ? 600 : 400, color: n.centro.ativo ? 'var(--fg-0)' : 'var(--fg-3)' }}>{n.centro.nome}</span>
                    {n.centro.codigo && <span style={{ fontSize: 11, color: 'var(--fg-3)', marginLeft: 6 }}>{n.centro.codigo}</span>}
                    {n.filhos.length > 0 && <span style={{ fontSize: 10.5, color: 'var(--fg-3)', marginLeft: 8 }}>(rollup)</span>}
                  </td>
                  <td style={{ ...td, textAlign: 'right' }}><span className="mono tabular" style={{ color: 'var(--danger)' }}>{n.total.despesas ? formatarMoeda(n.total.despesas) : '—'}</span></td>
                  <td style={{ ...td, textAlign: 'right' }}><span className="mono tabular" style={{ color: 'var(--success)' }}>{n.total.receitas ? formatarMoeda(n.total.receitas) : '—'}</span></td>
                  <td style={{ ...td, textAlign: 'right' }}><span className="mono tabular" style={{ fontWeight: 600, color: n.saldo >= 0 ? 'var(--fg-1)' : 'var(--danger)' }}>{formatarMoeda(n.saldo)}</span></td>
                  <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {podeAcao('financeiro', 'criar') && <Button variant="ghost" onClick={() => novoFilho(n.centro.id)} title="Adicionar subcentro">+ Sub</Button>}
                    {podeAcao('financeiro', 'editar') && <Button variant="ghost" onClick={() => editarNome(n.centro.id, n.centro.nome)}>Renomear</Button>}
                    {podeAcao('financeiro', 'excluir') && <Button variant="ghost" onClick={() => remover(n.centro.id, n.centro.nome)} style={{ color: 'var(--danger)' }}>Excluir</Button>}
                  </td>
                </tr>
              ))}
              {rollupQ.data && (rollupQ.data.semCentro.despesas > 0 || rollupQ.data.semCentro.receitas > 0) && (
                <tr style={{ borderTop: '1px solid var(--bd-2)', background: 'var(--bg-1)' }}>
                  <td style={{ ...td, color: 'var(--fg-3)', fontStyle: 'italic' }}>Sem centro de custo</td>
                  <td style={{ ...td, textAlign: 'right' }}><span className="mono tabular" style={{ color: 'var(--danger)' }}>{formatarMoeda(rollupQ.data.semCentro.despesas)}</span></td>
                  <td style={{ ...td, textAlign: 'right' }}><span className="mono tabular" style={{ color: 'var(--success)' }}>{formatarMoeda(rollupQ.data.semCentro.receitas)}</span></td>
                  <td style={{ ...td, textAlign: 'right' }}><span className="mono tabular">{formatarMoeda(rollupQ.data.semCentro.receitas - rollupQ.data.semCentro.despesas)}</span></td>
                  <td style={td} />
                </tr>
              )}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

const th: React.CSSProperties = { padding: '9px 16px', textAlign: 'right', fontWeight: 600 };
const td: React.CSSProperties = { padding: '9px 16px', verticalAlign: 'middle' };
