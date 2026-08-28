import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Badge, Card, KPI, PageHeader } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { formatarMoeda } from '@churrascaria/shared';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { usePeriodo, periodoParams } from '../periodo/PeriodoContext';
import { PeriodFilter } from '../ui/PeriodFilter';
import { CentroCustoSelect } from './financeiro/CentroCustoSelect';

type TipoLinha = 'receita' | 'deducao' | 'subtotal' | 'resultado';
interface LinhaDRE { chave: string; label: string; valor: number; tipo: TipoLinha; margemPct?: number }
interface CategoriaValor { categoria: string; valor: number }

interface DREResp {
  periodo: { tipo: string; inicio: string; fim: string };
  regime: string;
  receitaLiquida: number;
  lucroBruto: number;
  ebitda: number;
  resultadoLiquido: number;
  margemBrutaPct: number;
  margemEbitdaPct: number;
  margemLiquidaPct: number;
  centroCustoId: string | null;
  avisoCentro: string | null;
  linhas: LinhaDRE[];
  detalhes: {
    receitas: CategoriaValor[];
    devolucoes: CategoriaValor[];
    impostos: CategoriaValor[];
    despesasOperacionais: CategoriaValor[];
    despesasFinanceiras: CategoriaValor[];
    cmv: { saidasVenda: number; entradasDevolucao: number; liquido: number };
    comprasExcluidas: { valor: number; categorias: CategoriaValor[]; nota: string };
  };
}

export function DRE({ embutido }: { embutido?: boolean } = {}) {
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const periodo = usePeriodo();
  const [centroCustoId, setCentroCustoId] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['dre', empresaId, periodo.modo, periodo.inicioISO, periodo.fimISO, centroCustoId],
    queryFn: async () =>
      (await api.get<DREResp>('/relatorios/dre', {
        params: { empresaId, ...periodoParams(periodo), grupo: 'false', centroCustoId: centroCustoId || undefined },
      })).data,
    enabled: !!empresaId,
  });

  return (
    <div className="fade-in">
      <PageHeader compacto={embutido}
        icon={<Icons.book size={19} />}
        title="DRE"
        subtitle={`${empresaSelecionada?.nome ?? 'Empresa não selecionada'} · Demonstração do Resultado (competência)`}
        actions={
          <>
            <div style={{ minWidth: 190 }}>
              <CentroCustoSelect empresaId={empresaId} value={centroCustoId} onChange={setCentroCustoId} vazioLabel="Todos os centros" />
            </div>
            <PeriodFilter />
          </>
        }
      />

      {data?.avisoCentro && (
        <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 6, fontSize: 12, background: 'var(--warning-soft)', color: 'var(--warning)' }}>
          {data.avisoCentro}
        </div>
      )}

      {isError && (
        <Card padding={48}>
          <div style={{ textAlign: 'center', color: 'var(--danger)' }}>Falha ao carregar o DRE.</div>
        </Card>
      )}
      {isLoading && (
        <Card padding={48}>
          <div style={{ textAlign: 'center', color: 'var(--fg-3)' }}>Calculando…</div>
        </Card>
      )}

      {data && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
            <KPI label="Receita Líquida" value={formatarMoeda(data.receitaLiquida)} sub="bruta − devoluções − impostos" icon={<Icons.trending size={13} />} tone="info" />
            <KPI label="Lucro Bruto" value={formatarMoeda(data.lucroBruto)} sub={`margem ${data.margemBrutaPct.toFixed(1)}%`} icon={<Icons.barChart size={13} />} tone="accent" />
            <KPI label="EBITDA Operacional" value={formatarMoeda(data.ebitda)} sub={`margem ${data.margemEbitdaPct.toFixed(1)}%`} icon={<Icons.activity size={13} />} tone={data.ebitda >= 0 ? 'success' : 'danger'} />
            <KPI label="Resultado Líquido" value={formatarMoeda(data.resultadoLiquido)} sub={`margem ${data.margemLiquidaPct.toFixed(1)}%`} icon={<Icons.dollar size={13} />} tone={data.resultadoLiquido >= 0 ? 'success' : 'danger'} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 10, alignItems: 'start' }}>
            {/* Demonstrativo */}
            <Card padding={0}>
              <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Demonstração do Resultado</div>
                <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Regime de competência · CMV pelo custo médio das saídas</div>
              </div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <tbody>
                  {data.linhas.map((l) => (
                    <LinhaRow key={l.chave} linha={l} />
                  ))}
                </tbody>
              </table>
            </Card>

            {/* Composição / transparência */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <Card padding={0}>
                <SecaoHeader title="CMV — custo das saídas" />
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <tbody>
                    <DetalheRow label="Saídas por venda (custo médio)" valor={data.detalhes.cmv.saidasVenda} />
                    <DetalheRow label="(−) Devoluções ao estoque" valor={-data.detalhes.cmv.entradasDevolucao} />
                    <DetalheRow label="= CMV do período" valor={data.detalhes.cmv.liquido} forte />
                  </tbody>
                </table>
              </Card>

              <Card padding={14}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                  <Icons.box size={14} />
                  <span style={{ fontSize: 12.5, fontWeight: 600 }}>Compras não entram como despesa</span>
                  <Badge tone="info">{formatarMoeda(data.detalhes.comprasExcluidas.valor)}</Badge>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--fg-3)', lineHeight: 1.5 }}>{data.detalhes.comprasExcluidas.nota}</div>
              </Card>

              <Composicao titulo="Receitas" itens={data.detalhes.receitas} />
              <Composicao titulo="Devoluções" itens={data.detalhes.devolucoes} />
              <Composicao titulo="Impostos" itens={data.detalhes.impostos} />
              <Composicao titulo="Despesas Operacionais" itens={data.detalhes.despesasOperacionais} />
              <Composicao titulo="Despesas Financeiras" itens={data.detalhes.despesasFinanceiras} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function LinhaRow({ linha }: { linha: LinhaDRE }) {
  const ehSubtotal = linha.tipo === 'subtotal';
  const ehResultado = linha.tipo === 'resultado';
  const ehDeducao = linha.tipo === 'deducao';
  const destaque = ehSubtotal || ehResultado;

  const corValor = ehDeducao
    ? 'var(--danger)'
    : ehResultado
      ? (linha.valor >= 0 ? 'var(--success)' : 'var(--danger)')
      : 'var(--fg-0)';

  return (
    <tr
      style={{
        borderTop: destaque ? '1px solid var(--bd-2)' : 'none',
        borderBottom: '1px solid var(--bd-1)',
        background: ehResultado ? 'var(--bg-2)' : 'transparent',
      }}
    >
      <td style={{ padding: ehResultado ? '12px 16px' : '9px 16px', color: ehDeducao ? 'var(--fg-2)' : 'var(--fg-0)', fontWeight: destaque ? 600 : 400, paddingLeft: ehDeducao ? 28 : 16 }}>
        {linha.label}
        {linha.margemPct !== undefined && (
          <Badge tone={linha.margemPct >= 0 ? 'success' : 'danger'}>{linha.margemPct.toFixed(1)}%</Badge>
        )}
      </td>
      <td style={{ padding: ehResultado ? '12px 16px' : '9px 16px', textAlign: 'right' }}>
        <span className="mono tabular" style={{ fontWeight: destaque ? 700 : 500, fontSize: ehResultado ? 14 : 12.5, color: corValor }}>
          {formatarMoeda(linha.valor)}
        </span>
      </td>
    </tr>
  );
}

function SecaoHeader({ title }: { title: string }) {
  return (
    <div style={{ padding: '11px 14px', borderBottom: '1px solid var(--bd-1)', fontSize: 12, fontWeight: 600, color: 'var(--fg-1)' }}>
      {title}
    </div>
  );
}

function DetalheRow({ label, valor, forte }: { label: string; valor: number; forte?: boolean }) {
  return (
    <tr style={{ borderBottom: '1px solid var(--bd-1)' }}>
      <td style={{ padding: '8px 14px', color: forte ? 'var(--fg-0)' : 'var(--fg-2)', fontWeight: forte ? 600 : 400 }}>{label}</td>
      <td style={{ padding: '8px 14px', textAlign: 'right' }}>
        <span className="mono tabular" style={{ fontWeight: forte ? 600 : 500, color: 'var(--fg-0)' }}>{formatarMoeda(valor)}</span>
      </td>
    </tr>
  );
}

function Composicao({ titulo, itens }: { titulo: string; itens: CategoriaValor[] }) {
  if (!itens || itens.length === 0) return null;
  return (
    <Card padding={0}>
      <SecaoHeader title={titulo} />
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <tbody>
          {itens.map((c) => (
            <tr key={c.categoria} style={{ borderBottom: '1px solid var(--bd-1)' }}>
              <td style={{ padding: '7px 14px', color: 'var(--fg-2)' }}>{c.categoria}</td>
              <td style={{ padding: '7px 14px', textAlign: 'right' }}>
                <span className="mono tabular" style={{ color: 'var(--fg-1)' }}>{formatarMoeda(c.valor)}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
