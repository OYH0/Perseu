import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, Card, KPI, PageHeader, tdStyle, thStyle, Tabela } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { useLargura } from '../ui/useLargura';
import { formatarMoeda, formatarVariacao, formatarEixoY, MESES_ABREV, formatarRelativo } from '@perseu/shared';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { usePeriodo, periodoParams } from '../periodo/PeriodoContext';
import { PeriodFilter } from '../ui/PeriodFilter';

interface DashboardKpis {
  receitaHoje: number;
  receitaAnterior: number;
  despesasHoje: number;
  despesasAnterior: number;
  lucroLiquido: number;
  lucroAnterior: number;
  pedidosAbertos: number;
  pedidosPendentes: number;
}

interface MesGrafico {
  mes: string;
  mesIndex: number;
  receitas: number | null;
  despesas: number | null;
  futuro: boolean;
  /** Mês anterior à abertura da empresa — não entra no gráfico (ver grafico-meses.ts). */
  antesDoInicio?: boolean;
}

interface ItemMov {
  itemId: string;
  nome: string;
  totalMovimentacoes: number;
  entradas: number;
  saidas: number;
}

interface AlertaApi {
  id: string;
  severidade: 'critico' | 'atencao' | 'info';
  fonte: 'estoque' | 'financeiro';
  titulo: string;
  descricao: string;
  geradoEm: string;
}

interface AlertasResp {
  alertas: AlertaApi[];
  totalCriticos: number;
}

export function Dashboard() {
  const navigate = useNavigate();
  const { empresaSelecionada, usuario } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const periodo = usePeriodo();

  const kpis = useQuery({
    queryKey: ['dashboard', 'kpis', empresaId, periodo.modo, periodo.inicioISO, periodo.fimISO],
    queryFn: async () =>
      (
        await api.get<DashboardKpis>('/dashboard/kpis', {
          params: { empresaId, ...periodoParams(periodo) },
        })
      ).data,
    enabled: !!empresaId,
  });

  const grafico = useQuery({
    queryKey: ['dashboard', 'grafico', empresaId],
    queryFn: async () =>
      (await api.get<MesGrafico[]>('/dashboard/grafico-financeiro', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });

  const itensMov = useQuery({
    queryKey: ['dashboard', 'itens-mov', empresaId],
    queryFn: async () =>
      (await api.get<ItemMov[]>('/dashboard/itens-movimentados', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });

  const alertas = useQuery({
    queryKey: ['dashboard', 'alertas-recentes', empresaId],
    queryFn: async () =>
      (await api.get<AlertasResp>('/dashboard/alertas-recentes', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });

  const k = kpis.data;
  const variacaoRec = k ? formatarVariacao(k.receitaHoje, k.receitaAnterior) : '—';
  const variacaoDesp = k ? formatarVariacao(k.despesasHoje, k.despesasAnterior) : '—';
  const variacaoLucro = k ? formatarVariacao(k.lucroLiquido, k.lucroAnterior) : '—';

  const saudacao = (() => {
    const h = new Date().getHours();
    if (h < 12) return 'Bom dia';
    if (h < 18) return 'Boa tarde';
    return 'Boa noite';
  })();

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.home size={19} />}
        title="Visão Geral"
        subtitle={`${saudacao}, ${usuario?.nome.split(' ')[0] ?? ''}`}
        actions={<PeriodFilter />}
      />

      <div className="grid-4" style={{ gap: 10, marginBottom: 12 }}>
        <KPI
          label="Receita"
          value={k ? formatarMoeda(k.receitaHoje) : '—'}
          sub="vs. período anterior"
          icon={<Icons.trending size={13} />}
          tone="success"
          trend={k ? { dir: variacaoRec.startsWith('+') ? 'up' : 'down', value: variacaoRec } : undefined}
        />
        <KPI
          label="Despesas"
          value={k ? formatarMoeda(k.despesasHoje) : '—'}
          sub="vs. período anterior"
          icon={<Icons.trendingDown size={13} />}
          tone="danger"
          trend={k ? { dir: variacaoDesp.startsWith('+') ? 'up' : 'down', value: variacaoDesp } : undefined}
        />
        <KPI
          label="Lucro líquido"
          value={k ? formatarMoeda(k.lucroLiquido) : '—'}
          sub="vs. período anterior"
          icon={<Icons.dollar size={13} />}
          tone="accent"
          trend={k ? { dir: variacaoLucro.startsWith('+') ? 'up' : 'down', value: variacaoLucro } : undefined}
        />
        <KPI
          label="Pedidos abertos"
          value={k?.pedidosAbertos ?? '—'}
          sub={k ? `${k.pedidosPendentes} pendem aprovação` : ''}
          icon={<Icons.cart size={13} />}
          tone="info"
        />
      </div>

      <div className="grid-principal" style={{ gap: 10, marginBottom: 12 }}>
        <Card padding={0}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Movimentação financeira</div>
            <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>Receitas vs. despesas — {new Date().getFullYear()}</div>
          </div>
          <div style={{ padding: 16, minHeight: 240 }}>
            {grafico.isLoading && <SkeletonInline texto="Carregando gráfico…" />}
            {grafico.data && <BarChartAno data={grafico.data} />}
            {grafico.isError && <ErroInline />}
          </div>
        </Card>

        <Card padding={0}>
          <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Itens mais movimentados</div>
            <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>Últimos 7 dias</div>
          </div>
          <div style={{ padding: 16 }}>
            <DonutDeItens itens={itensMov.data ?? []} loading={itensMov.isLoading} />
          </div>
        </Card>
      </div>

      <div className="grid-principal" style={{ gap: 10 }}>
        <Card padding={0}>
          <div
            style={{
              padding: '14px 16px',
              borderBottom: '1px solid var(--bd-1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>Itens mais movimentados</div>
              <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>Top 5 — últimos 7 dias</div>
            </div>
            <Button variant="ghost" size="sm" onClick={() => navigate('/inventario')}>
              Ver todos
            </Button>
          </div>
          {itensMov.isLoading && <SkeletonInline texto="Carregando…" />}
          {itensMov.data && itensMov.data.length === 0 && <SkeletonInline texto="Sem movimentações no período" />}
          {itensMov.data && itensMov.data.length > 0 && (
            <Tabela>
              <thead>
                <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
                  <th style={{ ...thStyle, width: 48 }}>#</th>
                  <th style={thStyle}>Item</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Entradas</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Saídas</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {itensMov.data.map((it, i) => (
                  <tr key={it.itemId} style={{ borderBottom: i < itensMov.data.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                    <td style={tdStyle}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: 22,
                          height: 22,
                          borderRadius: 6,
                          background: 'var(--bg-2)',
                          color: 'var(--fg-2)',
                          fontSize: 13,
                          fontWeight: 600,
                        }}
                      >
                        {i + 1}
                      </span>
                    </td>
                    <td style={{ ...tdStyle, fontWeight: 500 }}>{it.nome}</td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      <span className="mono" style={{ color: 'var(--success)' }}>↑ {it.entradas}</span>
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      <span className="mono" style={{ color: 'var(--danger)' }}>↓ {it.saidas}</span>
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      <span className="mono tabular" style={{ fontWeight: 600 }}>
                        {it.totalMovimentacoes} movim.
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Tabela>
          )}
        </Card>

        <Card padding={0}>
          <div
            style={{
              padding: '14px 16px',
              borderBottom: '1px solid var(--bd-1)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 600 }}>Alertas recentes</div>
            {(alertas.data?.totalCriticos ?? 0) > 0 && (
              <Badge tone="danger">{alertas.data!.totalCriticos} críticos</Badge>
            )}
          </div>
          <div style={{ padding: 8 }}>
            {alertas.isLoading && <SkeletonInline texto="Carregando…" />}
            {alertas.data && alertas.data.alertas.length === 0 && <SkeletonInline texto="Nenhum alerta." />}
            {alertas.data?.alertas.map((a) => (
              <div
                key={a.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 6,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  cursor: 'pointer',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-2)')}
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                <span
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 6,
                    background: `var(--${a.severidade === 'critico' ? 'danger' : a.severidade === 'atencao' ? 'warning' : 'info'}-soft)`,
                    color: `var(--${a.severidade === 'critico' ? 'danger' : a.severidade === 'atencao' ? 'warning' : 'info'})`,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {a.fonte === 'financeiro' ? <Icons.dollar size={14} /> : <Icons.snowflake size={14} />}
                </span>
                {/* `truncar`: a linha do alerta é compacta e o título pode ser longo
                    ("NF 90008 Distribuidora MobileTech…"). Sem isto o texto era
                    CORTADO pela borda, sem reticências — o usuário não tinha como
                    saber que faltava conteúdo. O título completo fica no `title`. */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="truncar" title={a.titulo} style={{ fontSize: 14, fontWeight: 500, color: 'var(--fg-0)' }}>{a.titulo}</div>
                  <div className="truncar" style={{ fontSize: 13, color: 'var(--fg-3)' }}>{a.fonte === 'financeiro' ? 'Despesa' : 'Estoque'}</div>
                </div>
                <Badge
                  tone={a.severidade === 'critico' ? 'danger' : a.severidade === 'atencao' ? 'warning' : 'info'}
                  dot
                >
                  {a.severidade === 'critico' ? 'Crítico' : a.severidade === 'atencao' ? 'Atenção' : 'Info'}
                </Badge>
                <span style={{ fontSize: 13, color: 'var(--fg-3)', minWidth: 28, textAlign: 'right' }}>
                  {formatarRelativo(a.geradoEm)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function BarChartAno({ data }: { data: MesGrafico[] }) {
  // Começa no mês de abertura da empresa, não em janeiro: antes disso eram
  // barras de zero para um período em que a empresa não existia, empurrando os
  // dados todos para a direita. O corte vem do backend (`antesDoInicio`).
  const ordered: MesGrafico[] = MESES_ABREV.map((mes, i) => {
    const found = data.find((d) => d.mesIndex === i);
    return found ?? { mes, mesIndex: i, receitas: null, despesas: null, futuro: true };
  }).filter((d) => !d.antesDoInicio);
  const maxVal = Math.max(1, ...ordered.flatMap((d) => [d.receitas ?? 0, d.despesas ?? 0]));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * maxVal);
  const HEIGHT = 200;
  const PAD_X = 12;
  const EIXO = 36; // faixa reservada aos rótulos do eixo Y

  // Desenhado no tamanho REAL do container. Antes era um viewBox esticado por
  // `preserveAspectRatio="none"`, cuja largura dependia da quantidade de barras:
  // com poucas barras o fator de esticamento passava de 12× e o gráfico saía
  // deformado — barras enormes, texto achatado. Ver ui/useLargura.ts.
  const [ref, largura] = useLargura<HTMLDivElement>();
  const totalW = Math.max(largura, 320);

  // A barra se adapta ao espaço, entre um mínimo legível e um máximo que impede
  // o "gráfico gigante" quando há poucos meses. A folga vira espaçamento.
  const util = totalW - EIXO - PAD_X * 2;
  const porGrupo = ordered.length > 0 ? util / ordered.length : util;
  const BAR_W = Math.max(6, Math.min(28, Math.floor((porGrupo - 14) / 2)));
  const GAP = Math.max(2, Math.round(BAR_W / 3));
  const GROUP_W = BAR_W * 2 + GAP;
  const passo = ordered.length > 0 ? util / ordered.length : 0;

  return (
    <div ref={ref} style={{ width: '100%' }}>
    {largura > 0 && (
    <svg
      width={totalW}
      height={HEIGHT + 36}
      viewBox={`0 0 ${totalW} ${HEIGHT + 36}`}
      style={{ display: 'block', maxWidth: '100%' }}
    >
      {ticks.map((t, i) => {
        const y = HEIGHT - (t / maxVal) * HEIGHT;
        return (
          <g key={i}>
            <line x1={EIXO} x2={totalW - PAD_X} y1={y} y2={y} stroke="var(--bd-1)" strokeDasharray="2 4" />
            <text x={4} y={y + 3} fontSize={9} fill="var(--fg-3)" className="mono">
              {formatarEixoY(t)}
            </text>
          </g>
        );
      })}
      {ordered.map((d, i) => {
        const x = PAD_X + EIXO + i * passo + (passo - GROUP_W) / 2;
        const recH = d.receitas != null ? (d.receitas / maxVal) * HEIGHT : 0;
        const despH = d.despesas != null ? (d.despesas / maxVal) * HEIGHT : 0;
        return (
          <g key={i}>
            {d.futuro || (d.receitas == null && d.despesas == null) ? (
              <rect
                x={x}
                y={HEIGHT - 8}
                width={GROUP_W}
                height={8}
                rx={1}
                fill="none"
                stroke="var(--bd-1)"
                strokeDasharray="3 3"
              />
            ) : (
              <>
                <rect x={x} y={HEIGHT - recH} width={BAR_W} height={recH} rx={1} fill="var(--success)" />
                <rect
                  x={x + BAR_W + GAP}
                  y={HEIGHT - despH}
                  width={BAR_W}
                  height={despH}
                  rx={1}
                  fill="var(--danger)"
                />
              </>
            )}
            <text x={x + GROUP_W / 2} y={HEIGHT + 16} fontSize={10} textAnchor="middle" fill="var(--fg-3)">
              {d.mes}
            </text>
          </g>
        );
      })}
      <g transform={`translate(${PAD_X + EIXO}, ${HEIGHT + 30})`}>
        <rect width={8} height={8} fill="var(--success)" rx={1} />
        <text x={12} y={7} fontSize={10} fill="var(--fg-2)">
          Receitas
        </text>
        <rect x={72} width={8} height={8} fill="var(--danger)" rx={1} />
        <text x={84} y={7} fontSize={10} fill="var(--fg-2)">
          Despesas
        </text>
      </g>
    </svg>
    )}
    </div>
  );
}

function DonutDeItens({ itens, loading }: { itens: ItemMov[]; loading: boolean }) {
  if (loading) return <SkeletonInline texto="Carregando…" />;
  if (itens.length === 0) return <SkeletonInline texto="Sem movimentações no período" />;

  const top = itens.slice(0, 6);
  const total = top.reduce((s, i) => s + i.saidas, 0);
  if (total === 0) return <SkeletonInline texto="Sem saídas no período" />;
  const fatias = top.map((it, i) => ({
    nome: it.nome,
    pct: Math.round((it.saidas / total) * 100),
    cor: ['var(--accent)', 'var(--violet)', 'var(--info)', 'var(--success)', 'var(--warning)', 'var(--fg-3)'][i]!,
  }));

  const R = 56;
  const C = 2 * Math.PI * R;
  let cum = 0;
  const GAP = 2;

  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <svg width={140} height={140} viewBox="0 0 140 140">
        <circle cx={70} cy={70} r={R} fill="none" stroke="var(--bg-2)" strokeWidth={14} />
        {fatias.map((f, i) => {
          const len = (f.pct / 100) * C - GAP;
          const offset = -cum;
          cum += (f.pct / 100) * C;
          return (
            <circle
              key={i}
              cx={70}
              cy={70}
              r={R}
              fill="none"
              stroke={f.cor}
              strokeWidth={14}
              strokeDasharray={`${len} ${C - len}`}
              strokeDashoffset={offset}
              transform="rotate(-90 70 70)"
            />
          );
        })}
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1 }}>
        {fatias.map((f, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <span style={{ width: 8, height: 8, borderRadius: 8, background: f.cor }} />
            <span style={{ flex: 1, color: 'var(--fg-1)' }}>{f.nome}</span>
            <span className="mono tabular" style={{ color: 'var(--fg-2)', fontWeight: 500 }}>
              {f.pct}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SkeletonInline({ texto }: { texto: string }) {
  return (
    <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--fg-3)', fontSize: 14 }}>{texto}</div>
  );
}

function ErroInline() {
  return (
    <div style={{ padding: 24, color: 'var(--danger)', fontSize: 14, textAlign: 'center' }}>
      Falha ao carregar dados da API
    </div>
  );
}
