import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, KPI, PageHeader, tdStyle } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { formatarMoeda, formatarVariacao, formatarEixoY, MESES_ABREV } from '@churrascaria/shared';
import { api, downloadPdf } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

const PERIODOS = ['Mês', 'Trimestre', 'Semestre', 'Ano'] as const;
type PeriodoUi = (typeof PERIODOS)[number];
const PERIODO_QUERY: Record<PeriodoUi, string> = { Mês: 'mes', Trimestre: 'trimestre', Semestre: 'semestre', Ano: 'ano' };

interface Consolidado {
  periodo: { tipo: string; inicio: string; fim: string };
  kpis: {
    totalReceitas: number;
    totalDespesas: number;
    lucroLiquido: number;
    margemPct: number;
    comparativoAnterior: { totalReceitas: number; totalDespesas: number; lucroLiquido: number };
  };
  indicadores: {
    saldoPeriodo: number;
    totalRecebido: number;
    totalPago: number;
    aReceber: number;
    aPagar: number;
    roiEstimadoPct: number;
  };
  distribuicaoDespesas: { categoria: string; valor: number; percentual: number }[];
  receitasPorEmpresa: { empresaId: string; nome: string; valor: number; percentual: number }[];
  evolucaoMensal: { mes: string; mesIndex: number; receitas: number | null; despesas: number | null; lucro: number | null; futuro: boolean }[];
}

export function Relatorios() {
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const [periodo, setPeriodo] = useState<PeriodoUi>('Ano');

  // Relatórios são sempre da empresa selecionada no topbar — para ver outra,
  // basta trocar a empresa ativa. Não há mais consolidação por grupo.
  const { data, isLoading, isError } = useQuery({
    queryKey: ['relatorios', empresaId, periodo],
    queryFn: async () =>
      (
        await api.get<Consolidado>('/relatorios/consolidado', {
          params: { empresaId, periodo: PERIODO_QUERY[periodo], grupo: 'false' },
        })
      ).data,
    enabled: !!empresaId,
  });

  const [feedback, setFeedback] = useState<string | null>(null);
  const exportarPdf = async () => {
    try {
      await downloadPdf('/export/relatorios.pdf', {
        empresaId,
        periodo: PERIODO_QUERY[periodo],
      });
      setFeedback('PDF gerado');
    } catch {
      setFeedback('Falha ao exportar PDF');
    }
  };

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.chart size={19} />}
        title="Relatórios"
        subtitle={`${empresaSelecionada?.nome ?? 'Empresa não selecionada'} · indicadores financeiros`}
        actions={
          <>
            <SegmentedPeriodo value={periodo} onChange={setPeriodo} />
            <Button icon={<Icons.download size={13} />} onClick={exportarPdf}>
              Exportar PDF
            </Button>
          </>
        }
      />

      {feedback && (
        <div
          style={{
            marginBottom: 12,
            padding: '10px 14px',
            background: 'var(--success-soft)',
            color: 'var(--success)',
            borderRadius: 6,
            fontSize: 12.5,
          }}
        >
          {feedback}
        </div>
      )}

      {isError && (
        <Card padding={48}>
          <div style={{ textAlign: 'center', color: 'var(--danger)' }}>Falha ao carregar relatório.</div>
        </Card>
      )}

      {isLoading && (
        <Card padding={48}>
          <div style={{ textAlign: 'center', color: 'var(--fg-3)' }}>Calculando…</div>
        </Card>
      )}

      {data && (
        <>
          <KPIsConsolidado data={data} />
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10, marginBottom: 12 }}>
            <Card padding={0}>
              <CardHeader title="Evolução Mensal" subtitle="Receitas / Despesas / Lucro" />
              <div style={{ padding: 16 }}>
                <ThreeLineChart data={data.evolucaoMensal} />
              </div>
            </Card>
            <Card padding={0}>
              <CardHeader title="Distribuição de Despesas" subtitle="Por categoria" />
              <div style={{ padding: 16 }}>
                <DonutDespesas data={data.distribuicaoDespesas} />
              </div>
            </Card>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 10 }}>
            <Card padding={0}>
              <CardHeader title="Indicadores do período" subtitle="Resumo financeiro" />
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <tbody>
                  <IndicadorRow label="Saldo do período" valor={data.indicadores.saldoPeriodo} positivo />
                  <IndicadorRow label="Total recebido" valor={data.indicadores.totalRecebido} tone="success" />
                  <IndicadorRow label="Total pago" valor={data.indicadores.totalPago} tone="info" />
                  <IndicadorRow
                    label="A receber"
                    valor={data.indicadores.aReceber}
                    tone={data.indicadores.aReceber > 0 ? 'danger' : 'neutral'}
                  />
                  <IndicadorRow label="A pagar" valor={data.indicadores.aPagar} tone="warning" />
                  <tr>
                    <td style={{ ...tdStyle, color: 'var(--fg-2)' }}>ROI estimado</td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      <Badge tone={data.indicadores.roiEstimadoPct >= 0 ? 'success' : 'danger'}>
                        {data.indicadores.roiEstimadoPct.toFixed(1)}%
                      </Badge>
                    </td>
                  </tr>
                </tbody>
              </table>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function KPIsConsolidado({ data }: { data: Consolidado }) {
  const v = (atual: number, anterior: number) => (anterior !== 0 ? formatarVariacao(atual, anterior) : undefined);
  const variacaoRec = v(data.kpis.totalReceitas, data.kpis.comparativoAnterior.totalReceitas);
  const variacaoDesp = v(data.kpis.totalDespesas, data.kpis.comparativoAnterior.totalDespesas);
  const variacaoLucro = v(data.kpis.lucroLiquido, data.kpis.comparativoAnterior.lucroLiquido);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
      <KPI
        label="Total Receitas"
        value={formatarMoeda(data.kpis.totalReceitas)}
        sub="vs. período anterior"
        icon={<Icons.trending size={13} />}
        tone="success"
        trend={variacaoRec ? { dir: variacaoRec.startsWith('+') ? 'up' : 'down', value: variacaoRec } : undefined}
      />
      <KPI
        label="Total Despesas"
        value={formatarMoeda(data.kpis.totalDespesas)}
        sub="vs. período anterior"
        icon={<Icons.trendingDown size={13} />}
        tone="danger"
        trend={variacaoDesp ? { dir: variacaoDesp.startsWith('+') ? 'up' : 'down', value: variacaoDesp } : undefined}
      />
      <KPI
        label="Lucro Líquido"
        value={formatarMoeda(data.kpis.lucroLiquido)}
        sub="vs. período anterior"
        icon={<Icons.dollar size={13} />}
        tone="accent"
        trend={variacaoLucro ? { dir: variacaoLucro.startsWith('+') ? 'up' : 'down', value: variacaoLucro } : undefined}
      />
      <KPI
        label="Margem de Lucro"
        value={`${data.kpis.margemPct.toFixed(1)}%`}
        sub="período atual"
        icon={<Icons.chart size={13} />}
        tone="info"
      />
    </div>
  );
}

function CardHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>{subtitle}</div>
    </div>
  );
}

function ProgressBar({ pct }: { pct: number }) {
  return (
    <div style={{ height: 4, background: 'var(--bg-3)', borderRadius: 2, overflow: 'hidden' }}>
      <div style={{ width: `${Math.min(pct, 100)}%`, height: '100%', background: 'var(--accent)' }} />
    </div>
  );
}

function IndicadorRow({
  label,
  valor,
  positivo,
  tone,
}: {
  label: string;
  valor: number;
  positivo?: boolean;
  tone?: 'success' | 'info' | 'warning' | 'danger' | 'neutral';
}) {
  const color =
    tone === 'danger' ? 'var(--danger)' :
    tone === 'success' ? 'var(--success)' :
    tone === 'info' ? 'var(--info)' :
    tone === 'warning' ? 'var(--warning)' :
    positivo && valor >= 0 ? 'var(--success)' :
    positivo ? 'var(--danger)' :
    'var(--fg-0)';
  return (
    <tr style={{ borderBottom: '1px solid var(--bd-1)' }}>
      <td style={{ ...tdStyle, color: 'var(--fg-2)' }}>{label}</td>
      <td style={{ ...tdStyle, textAlign: 'right' }}>
        <span className="mono tabular" style={{ fontWeight: 600, color }}>
          {formatarMoeda(valor)}
        </span>
      </td>
    </tr>
  );
}

function SegmentedPeriodo({ value, onChange }: { value: PeriodoUi; onChange: (v: PeriodoUi) => void }) {
  return (
    <div
      style={{
        display: 'inline-flex',
        padding: 3,
        gap: 2,
        background: 'var(--bg-1)',
        border: '1px solid var(--bd-1)',
        borderRadius: 6,
      }}
    >
      {PERIODOS.map((p) => {
        const active = p === value;
        return (
          <button
            key={p}
            onClick={() => onChange(p)}
            style={{
              height: 24,
              padding: '0 10px',
              fontSize: 11.5,
              border: 'none',
              borderRadius: 4,
              background: active ? 'var(--bg-3)' : 'transparent',
              color: active ? 'var(--fg-0)' : 'var(--fg-2)',
              fontWeight: active ? 500 : 400,
            }}
          >
            {p}
          </button>
        );
      })}
    </div>
  );
}

function ThreeLineChart({ data }: { data: Consolidado['evolucaoMensal'] }) {
  const ordered = MESES_ABREV.map((mes, i) => data.find((d) => d.mesIndex === i) ?? { mes, mesIndex: i, receitas: null, despesas: null, lucro: null, futuro: true });
  const valores = ordered
    .flatMap((d) => [d.receitas ?? 0, d.despesas ?? 0, d.lucro ?? 0])
    .filter((v): v is number => v !== null);
  const maxVal = Math.max(1, ...valores);
  const minVal = Math.min(0, ...valores);
  const range = maxVal - minVal;
  const W = 600;
  const H = 220;
  const PADX = 36;
  const PADY = 12;
  const drawable = ordered.filter((d) => !d.futuro);
  if (drawable.length === 0) return <div style={{ textAlign: 'center', color: 'var(--fg-3)', fontSize: 12, padding: 32 }}>Sem dados</div>;
  const stepX = (W - 2 * PADX) / Math.max(1, drawable.length - 1);
  const y = (v: number) => H - PADY - ((v - minVal) / range) * (H - 2 * PADY);

  function path(series: 'receitas' | 'despesas' | 'lucro'): string {
    return drawable
      .map((d, i) => {
        const val = d[series] as number | null;
        if (val == null) return '';
        return `${i === 0 ? 'M' : 'L'} ${PADX + i * stepX} ${y(val)}`;
      })
      .join(' ');
  }

  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H + 30}`} preserveAspectRatio="none" style={{ display: 'block' }}>
      {[0, 0.25, 0.5, 0.75, 1].map((t, i) => {
        const yt = PADY + (1 - t) * (H - 2 * PADY);
        const val = minVal + t * range;
        return (
          <g key={i}>
            <line x1={PADX} x2={W - PADX} y1={yt} y2={yt} stroke="var(--bd-1)" strokeDasharray="2 4" />
            <text x={4} y={yt + 3} fontSize={9} fill="var(--fg-3)" className="mono">
              {formatarEixoY(val)}
            </text>
          </g>
        );
      })}
      <path d={path('receitas')} fill="none" stroke="var(--success)" strokeWidth={1.75} />
      <path d={path('despesas')} fill="none" stroke="var(--danger)" strokeWidth={1.75} />
      <path d={path('lucro')} fill="none" stroke="var(--accent)" strokeWidth={1.75} strokeDasharray="4 3" />
      {drawable.map((d, i) => (
        <g key={i}>
          {d.receitas != null && (
            <circle cx={PADX + i * stepX} cy={y(d.receitas)} r={2.5} fill="var(--success)" />
          )}
          {d.despesas != null && (
            <circle cx={PADX + i * stepX} cy={y(d.despesas)} r={2.5} fill="var(--danger)" />
          )}
          <text x={PADX + i * stepX} y={H + 14} fontSize={10} textAnchor="middle" fill="var(--fg-3)">
            {d.mes}
          </text>
        </g>
      ))}
      <g transform={`translate(${PADX}, ${H + 28})`}>
        <rect width={8} height={8} fill="var(--success)" rx={1} />
        <text x={12} y={7} fontSize={10} fill="var(--fg-2)">Receitas</text>
        <rect x={72} width={8} height={8} fill="var(--danger)" rx={1} />
        <text x={84} y={7} fontSize={10} fill="var(--fg-2)">Despesas</text>
        <rect x={144} width={8} height={8} fill="var(--accent)" rx={1} />
        <text x={156} y={7} fontSize={10} fill="var(--fg-2)">Lucro</text>
      </g>
    </svg>
  );
}

function DonutDespesas({ data }: { data: Consolidado['distribuicaoDespesas'] }) {
  if (data.length === 0) {
    return <div style={{ textAlign: 'center', color: 'var(--fg-3)', fontSize: 12, padding: 32 }}>Sem despesas no período</div>;
  }
  const CORES: Record<string, string> = {
    Fixas: 'var(--violet)',
    Insumos: 'var(--danger)',
    Variáveis: 'var(--success)',
    Retiradas: 'var(--warning)',
  };
  const R = 56;
  const C = 2 * Math.PI * R;
  let cum = 0;
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <svg width={140} height={140} viewBox="0 0 140 140">
        <circle cx={70} cy={70} r={R} fill="none" stroke="var(--bg-2)" strokeWidth={14} />
        {data.map((d, i) => {
          const len = (d.percentual / 100) * C - 2;
          const offset = -cum;
          cum += (d.percentual / 100) * C;
          return (
            <circle
              key={i}
              cx={70}
              cy={70}
              r={R}
              fill="none"
              stroke={CORES[d.categoria] ?? 'var(--accent)'}
              strokeWidth={14}
              strokeDasharray={`${len} ${C - len}`}
              strokeDashoffset={offset}
              transform="rotate(-90 70 70)"
            />
          );
        })}
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
        {data.map((d, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5 }}>
            <span style={{ width: 8, height: 8, borderRadius: 8, background: CORES[d.categoria] ?? 'var(--accent)' }} />
            <span style={{ flex: 1, color: 'var(--fg-1)' }}>{d.categoria}</span>
            <span className="mono tabular" style={{ color: 'var(--fg-3)', fontSize: 11 }}>
              {formatarMoeda(d.valor)}
            </span>
            <span className="mono tabular" style={{ color: 'var(--fg-2)', fontWeight: 500, minWidth: 38, textAlign: 'right' }}>
              {d.percentual}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

