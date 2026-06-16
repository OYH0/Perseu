import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, KPI, PageHeader, Input, tdStyle, thStyle } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

interface DiaFluxo { data: string; entradas: number; saidas: number; saldoDia: number; saldoAcumulado: number }
interface FluxoResp {
  saldoInicial: number;
  dias: DiaFluxo[];
  totais: { entradasPrevistas: number; entradasRealizadas: number; saidasPrevistas: number; saidasRealizadas: number; saldoPrevisto: number };
}

function localISO(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
function addDias(n: number) { const d = new Date(); d.setDate(d.getDate() + n); return localISO(d); }
const ddmm = (iso: string) => iso.slice(5, 10).split('-').reverse().join('/');

type Horizonte = '30' | '60' | '90' | 'mes' | 'ano';

export function FluxoCaixa() {
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const [horizonte, setHorizonte] = useState<Horizonte>('30');
  const [saldoInicial, setSaldoInicial] = useState('0');

  const params: Record<string, string> = { empresaId, saldoInicial: String(Number(saldoInicial.replace(',', '.')) || 0) };
  if (horizonte === 'mes' || horizonte === 'ano') params.periodo = horizonte;
  else { params.periodo = 'personalizado'; params.inicio = localISO(new Date()); params.fim = addDias(Number(horizonte)); }

  const q = useQuery({
    queryKey: ['fluxo-caixa', { empresaId, horizonte, saldoInicial: params.saldoInicial }],
    queryFn: async () => (await api.get<FluxoResp>('/financeiro/fluxo-caixa', { params })).data,
    enabled: !!empresaId,
  });

  const f = q.data;
  const primeiroNegativo = f?.dias.find((d) => d.saldoAcumulado < 0) ?? null;

  const opcoes: { id: Horizonte; label: string }[] = [
    { id: '30', label: '30 dias' }, { id: '60', label: '60 dias' }, { id: '90', label: '90 dias' },
    { id: 'mes', label: 'Mês' }, { id: 'ano', label: 'Ano' },
  ];

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.activity size={19} />}
        title="Fluxo de Caixa"
        subtitle="Entradas e saídas previstas × realizadas, com saldo projetado"
        accent="var(--accent)"
        actions={
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: 'var(--fg-3)' }}>Saldo inicial</span>
            <Input inputMode="decimal" value={saldoInicial} onChange={(e) => setSaldoInicial(e.target.value)} style={{ width: 110 }} />
            {opcoes.map((o) => (
              <Button key={o.id} size="sm" variant={horizonte === o.id ? 'primary' : 'ghost'} onClick={() => setHorizonte(o.id)}>{o.label}</Button>
            ))}
          </div>
        }
      />

      {primeiroNegativo && (
        <Card padding={0} style={{ marginBottom: 12, background: 'var(--danger-soft)', borderColor: 'var(--danger)' }}>
          <div style={{ padding: '11px 16px', display: 'flex', alignItems: 'center', gap: 12, color: 'var(--danger)', fontSize: 13, fontWeight: 600 }}>
            <Icons.activity size={16} />
            <span>⚠ Caixa ficará negativo em {ddmm(primeiroNegativo.data)} — saldo projetado {formatarMoeda(primeiroNegativo.saldoAcumulado)}</span>
          </div>
        </Card>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
        <KPI label="Saldo inicial" value={f ? formatarMoeda(f.saldoInicial) : '—'} sub="ponto de partida" icon={<Icons.dollar size={13} />} tone="neutral" />
        <KPI label="Entradas previstas" value={f ? formatarMoeda(f.totais.entradasPrevistas) : '—'} sub={f ? `realizado ${formatarMoeda(f.totais.entradasRealizadas)}` : ''} icon={<Icons.trending size={13} />} tone="success" />
        <KPI label="Saídas previstas" value={f ? formatarMoeda(f.totais.saidasPrevistas) : '—'} sub={f ? `realizado ${formatarMoeda(f.totais.saidasRealizadas)}` : ''} icon={<Icons.trendingDown size={13} />} tone="danger" />
        <KPI label="Saldo projetado" value={f ? formatarMoeda(f.totais.saldoPrevisto) : '—'} sub="fim do período" icon={<Icons.activity size={13} />} tone={f && f.totais.saldoPrevisto < 0 ? 'danger' : 'accent'} />
      </div>

      <Card padding={0} style={{ marginBottom: 12 }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', fontSize: 13, fontWeight: 600, color: 'var(--fg-1)' }}>Projeção do período</div>
        <div style={{ padding: 16 }}>
          {q.isLoading && <div style={{ padding: 24, textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>Carregando…</div>}
          {f && f.dias.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>Sem movimentos no período (lembre-se: o fluxo usa as datas previstas/efetivas, não o vencimento).</div>}
          {f && f.dias.length > 0 && <FluxoChart dias={f.dias} saldoInicial={f.saldoInicial} />}
        </div>
      </Card>

      {f && f.dias.length > 0 && (
        <Card padding={0}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                <th style={thStyle}>Data</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Entradas</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Saídas</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Saldo do dia</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Saldo acumulado</th>
              </tr>
            </thead>
            <tbody>
              {f.dias.map((d, i) => (
                <tr key={d.data} style={{ borderBottom: i < f.dias.length - 1 ? '1px solid var(--bd-1)' : 'none', background: d.saldoAcumulado < 0 ? 'var(--danger-soft)' : undefined }}>
                  <td style={tdStyle}><span className="mono">{d.data.slice(0, 10).split('-').reverse().join('/')}</span></td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: d.entradas > 0 ? 'var(--success)' : 'var(--fg-3)' }} className="mono tabular">{d.entradas > 0 ? formatarMoeda(d.entradas) : '—'}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: d.saidas > 0 ? 'var(--danger)' : 'var(--fg-3)' }} className="mono tabular">{d.saidas > 0 ? formatarMoeda(d.saidas) : '—'}</td>
                  <td style={{ ...tdStyle, textAlign: 'right' }} className="mono tabular">{formatarMoeda(d.saldoDia)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', fontWeight: 600, color: d.saldoAcumulado < 0 ? 'var(--danger)' : 'var(--fg-0)' }} className="mono tabular">{formatarMoeda(d.saldoAcumulado)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function FluxoChart({ dias, saldoInicial }: { dias: DiaFluxo[]; saldoInicial: number }) {
  const HEIGHT = 200;
  const PAD_L = 44, PAD_R = 8, PAD_B = 26, PAD_T = 8;
  const n = dias.length;
  const colW = Math.max(14, Math.min(46, 760 / Math.max(1, n)));
  const totalW = PAD_L + n * colW + PAD_R;

  const maxBar = Math.max(1, ...dias.flatMap((d) => [d.entradas, d.saidas]));
  const saldos = [saldoInicial, ...dias.map((d) => d.saldoAcumulado)];
  const maxSaldo = Math.max(0, ...saldos);
  const minSaldo = Math.min(0, ...saldos);
  const rangeSaldo = maxSaldo - minSaldo || 1;
  const yBar = (v: number) => (PAD_T + (HEIGHT - PAD_T - PAD_B)) - (v / maxBar) * (HEIGHT - PAD_T - PAD_B) * 0.92;
  const ySaldo = (v: number) => PAD_T + ((maxSaldo - v) / rangeSaldo) * (HEIGHT - PAD_T - PAD_B);
  const base = PAD_T + (HEIGHT - PAD_T - PAD_B);
  const zeroY = ySaldo(0);

  const pts = dias.map((d, i) => `${PAD_L + i * colW + colW / 2},${ySaldo(d.saldoAcumulado)}`).join(' ');

  return (
    <svg width="100%" viewBox={`0 0 ${totalW} ${HEIGHT + 18}`} preserveAspectRatio="none" style={{ display: 'block' }}>
      {/* baseline + zero do saldo */}
      <line x1={PAD_L} x2={totalW - PAD_R} y1={base} y2={base} stroke="var(--bd-1)" />
      {minSaldo < 0 && <line x1={PAD_L} x2={totalW - PAD_R} y1={zeroY} y2={zeroY} stroke="var(--danger)" strokeDasharray="2 4" opacity={0.6} />}
      {dias.map((d, i) => {
        const x = PAD_L + i * colW;
        const eH = base - yBar(d.entradas);
        const sH = base - yBar(d.saidas);
        const bw = Math.max(3, colW / 2 - 2);
        return (
          <g key={d.data}>
            {d.entradas > 0 && <rect x={x + 2} y={base - eH} width={bw} height={eH} rx={1} fill="var(--success)" opacity={0.85} />}
            {d.saidas > 0 && <rect x={x + 2 + bw} y={base - sH} width={bw} height={sH} rx={1} fill="var(--danger)" opacity={0.85} />}
            {(i === 0 || i === n - 1 || i === Math.floor(n / 2)) && (
              <text x={x + colW / 2} y={HEIGHT - PAD_B + 16} fontSize={9} textAnchor="middle" fill="var(--fg-3)">{ddmm(d.data)}</text>
            )}
          </g>
        );
      })}
      {/* linha do saldo acumulado */}
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth={1.8} />
      {dias.map((d, i) => (
        <circle key={d.data} cx={PAD_L + i * colW + colW / 2} cy={ySaldo(d.saldoAcumulado)} r={2.2} fill={d.saldoAcumulado < 0 ? 'var(--danger)' : 'var(--accent)'} />
      ))}
      {/* legenda */}
      <g transform={`translate(${PAD_L}, ${HEIGHT + 12})`}>
        <rect width={8} height={8} fill="var(--success)" rx={1} /><text x={12} y={7} fontSize={10} fill="var(--fg-2)">Entradas</text>
        <rect x={78} width={8} height={8} fill="var(--danger)" rx={1} /><text x={90} y={7} fontSize={10} fill="var(--fg-2)">Saídas</text>
        <rect x={150} width={8} height={8} fill="var(--accent)" rx={1} /><text x={162} y={7} fontSize={10} fill="var(--fg-2)">Saldo acumulado</text>
      </g>
    </svg>
  );
}
