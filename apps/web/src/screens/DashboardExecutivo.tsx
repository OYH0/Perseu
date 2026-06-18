import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button, Card, KPI, PageHeader } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { FluxoChart, type DiaFluxo } from './financeiro/FluxoChart';

interface FluxoResp {
  saldoInicial: number;
  dias: DiaFluxo[];
  totais: { entradasPrevistas: number; entradasRealizadas: number; saidasPrevistas: number; saidasRealizadas: number; saldoPrevisto: number };
}
interface TopItem { label: string; total: number }
interface ExecResp {
  risco: { contasVencidas: number; valorVencido: number; recebimentosVencidos: number; valorAReceberVencido: number };
  topClientes: TopItem[];
  topFornecedores: TopItem[];
  topCategorias: TopItem[];
  topCentrosCusto: TopItem[];
  agenda: { tipo: 'pagar' | 'receber'; descricao: string; parte: string | null; valor: number; data: string; dias: number }[];
}

function localISO(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function addDias(n: number) { const d = new Date(); d.setDate(d.getDate() + n); return localISO(d); }

export function DashboardExecutivo() {
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const [horizonte, setHorizonte] = useState<30 | 60 | 90>(30);

  const fluxo = useQuery({
    queryKey: ['dash-exec', 'fluxo', empresaId, horizonte],
    queryFn: async () => (await api.get<FluxoResp>('/financeiro/fluxo-caixa', { params: { empresaId, periodo: 'personalizado', inicio: localISO(new Date()), fim: addDias(horizonte), saldoInicial: 0 } })).data,
    enabled: !!empresaId,
  });
  const fluxoMes = useQuery({
    queryKey: ['dash-exec', 'fluxo-mes', empresaId],
    queryFn: async () => (await api.get<FluxoResp>('/financeiro/fluxo-caixa', { params: { empresaId, periodo: 'mes' } })).data,
    enabled: !!empresaId,
  });
  const exec = useQuery({
    queryKey: ['dash-exec', 'agg', empresaId],
    queryFn: async () => (await api.get<ExecResp>('/financeiro/dashboard-executivo', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });

  const f = fluxo.data;
  const mes = fluxoMes.data;
  const e = exec.data;
  const saldoMes = mes ? mes.totais.entradasRealizadas - mes.totais.saidasRealizadas : null;
  const primeiroNegativo = f?.dias.find((d) => d.saldoAcumulado < 0) ?? null;
  const ddmm = (iso: string) => iso.slice(5, 10).split('-').reverse().join('/');

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.barChart size={19} />}
        title="Dashboard Executivo"
        subtitle="A saúde financeira do negócio em uma tela"
        accent="var(--accent)"
        actions={
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {([30, 60, 90] as const).map((h) => (
              <Button key={h} size="sm" variant={horizonte === h ? 'primary' : 'ghost'} onClick={() => setHorizonte(h)}>{h} dias</Button>
            ))}
          </div>
        }
      />

      {primeiroNegativo && (
        <Card padding={0} style={{ marginBottom: 12, background: 'var(--danger-soft)', borderColor: 'var(--danger)' }}>
          <div style={{ padding: '11px 16px', color: 'var(--danger)', fontSize: 13, fontWeight: 600 }}>
            ⚠ Caixa ficará negativo em {ddmm(primeiroNegativo.data)} — saldo projetado {formatarMoeda(primeiroNegativo.saldoAcumulado)}
          </div>
        </Card>
      )}

      {/* Linha 1 — Saúde financeira */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Saldo do mês (realizado)" value={saldoMes != null ? formatarMoeda(saldoMes) : '—'} sub="recebido − pago" icon={<Icons.dollar size={13} />} tone={saldoMes != null && saldoMes < 0 ? 'danger' : 'success'} />
        <KPI label={`Entradas previstas (${horizonte}d)`} value={f ? formatarMoeda(f.totais.entradasPrevistas) : '—'} sub="a receber" icon={<Icons.trending size={13} />} tone="success" />
        <KPI label={`Saídas previstas (${horizonte}d)`} value={f ? formatarMoeda(f.totais.saidasPrevistas) : '—'} sub="a pagar" icon={<Icons.trendingDown size={13} />} tone="danger" />
        <KPI label={`Saldo projetado (${horizonte}d)`} value={f ? formatarMoeda(f.totais.saldoPrevisto) : '—'} sub="previstas net" icon={<Icons.activity size={13} />} tone={f && f.totais.saldoPrevisto < 0 ? 'danger' : 'accent'} />
      </div>

      {/* Linha 2 — Risco */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Contas vencidas" value={e ? e.risco.contasVencidas : '—'} sub="a pagar em atraso" icon={<Icons.calendar size={13} />} tone="danger" />
        <KPI label="Valor vencido" value={e ? formatarMoeda(e.risco.valorVencido) : '—'} sub="a pagar" icon={<Icons.trendingDown size={13} />} tone="danger" />
        <KPI label="Inadimplência" value={e ? formatarMoeda(e.risco.valorAReceberVencido) : '—'} sub={e ? `${e.risco.recebimentosVencidos} conta(s)` : ''} icon={<Icons.dollar size={13} />} tone="warning" />
        <KPI label="Recebimentos vencidos" value={e ? e.risco.recebimentosVencidos : '—'} sub="a receber em atraso" icon={<Icons.calendar size={13} />} tone="warning" />
      </div>

      {/* Linha 3 — Operação: tops */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <TopList titulo="Top clientes" itens={e?.topClientes} tone="success" carregando={exec.isLoading} />
        <TopList titulo="Top fornecedores" itens={e?.topFornecedores} tone="info" carregando={exec.isLoading} />
        <TopList titulo="Maior gasto por categoria" itens={e?.topCategorias} tone="accent" carregando={exec.isLoading} />
        <TopList titulo="Maior gasto por centro de custo" itens={e?.topCentrosCusto} tone="neutral" carregando={exec.isLoading} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
        {/* Linha 4 — Fluxo */}
        <Card padding={0}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--fg-1)' }}>Fluxo de caixa — próximos {horizonte} dias</span>
            <Link to="/fluxo-caixa" style={{ fontSize: 11.5, color: 'var(--accent)', textDecoration: 'none', fontWeight: 600 }}>Ver completo →</Link>
          </div>
          <div style={{ padding: 16 }}>
            {fluxo.isLoading && <div style={{ padding: 24, textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>Carregando…</div>}
            {f && f.dias.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>Sem movimentos previstos/realizados no período.</div>}
            {f && f.dias.length > 0 && <FluxoChart dias={f.dias} saldoInicial={f.saldoInicial} />}
          </div>
        </Card>

        {/* Agenda financeira — eventos futuros */}
        <Card padding={0}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', fontSize: 13, fontWeight: 600, color: 'var(--fg-1)' }}>Agenda financeira</div>
          <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {exec.isLoading && <div style={{ color: 'var(--fg-3)', fontSize: 12, padding: 8 }}>Carregando…</div>}
            {e && e.agenda.length === 0 && <div style={{ color: 'var(--fg-3)', fontSize: 12, padding: 8 }}>Nada agendado (defina datas previstas em contas a pagar/receber).</div>}
            {e?.agenda.map((a, i) => (
              <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '7px 10px', background: 'var(--bg-0)', border: '1px solid var(--bd-1)', borderRadius: 6 }}>
                <span style={{ width: 6, height: 6, borderRadius: 6, background: a.tipo === 'receber' ? 'var(--success)' : 'var(--danger)', flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12, color: 'var(--fg-0)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{a.parte ?? a.descricao}</div>
                  <div style={{ fontSize: 10.5, color: 'var(--fg-3)' }}>{a.dias === 0 ? 'hoje' : `daqui ${a.dias} dia${a.dias > 1 ? 's' : ''}`} · {a.tipo === 'receber' ? 'receber' : 'pagar'}</div>
                </div>
                <span className="mono tabular" style={{ fontSize: 12.5, fontWeight: 600, color: a.tipo === 'receber' ? 'var(--success)' : 'var(--danger)' }}>{formatarMoeda(a.valor)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function TopList({ titulo, itens, tone, carregando }: { titulo: string; itens?: TopItem[]; tone: 'success' | 'info' | 'accent' | 'neutral'; carregando?: boolean }) {
  const max = Math.max(1, ...(itens ?? []).map((i) => i.total));
  return (
    <Card padding={0}>
      <div style={{ padding: '10px 13px', borderBottom: '1px solid var(--bd-1)', fontSize: 11, fontWeight: 600, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{titulo}</div>
      <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
        {carregando && <div style={{ color: 'var(--fg-3)', fontSize: 11.5 }}>Carregando…</div>}
        {itens && itens.length === 0 && <div style={{ color: 'var(--fg-3)', fontSize: 11.5 }}>Sem dados</div>}
        {(itens ?? []).slice(0, 5).map((it) => (
          <div key={it.label}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 11.5, marginBottom: 2 }}>
              <span style={{ color: 'var(--fg-1)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.label}</span>
              <span className="mono tabular" style={{ color: 'var(--fg-2)', whiteSpace: 'nowrap' }}>{formatarMoeda(it.total)}</span>
            </div>
            <div style={{ height: 3, background: 'var(--bg-2)', borderRadius: 2, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${(it.total / max) * 100}%`, background: `var(--${tone})` }} />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
