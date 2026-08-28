import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../ui/primitives';
import { Icons } from '../../ui/icons';
import { Segmented, type SegmentoDef } from '../../ui/Segmented';
import { DRE } from '../DRE';
import { Relatorios } from '../Relatorios';
import { CentrosCusto } from '../CentrosCusto';

type Visao = 'dre' | 'consolidado' | 'centros';

const SEGMENTOS: SegmentoDef<Visao>[] = [
  { id: 'dre', label: 'DRE' },
  { id: 'consolidado', label: 'Consolidado' },
  { id: 'centros', label: 'Centros de custo' },
];

const LEGENDA: Record<Visao, string> = {
  dre: 'Resultado do período: receita, custo, despesa e margem',
  consolidado: 'O grupo inteiro lado a lado, empresa por empresa',
  centros: 'Para onde o dinheiro foi, por centro de custo',
};

const VALIDAS = new Set<string>(SEGMENTOS.map((s) => s.id));

/**
 * Onde se decide. As três telas respondem à mesma pergunta — "como o negócio foi
 * no período?" — por recortes diferentes: resultado, comparação entre empresas e
 * rateio. São visões de um destino, não três destinos.
 */
export function RelatoriosShell() {
  const [params, setParams] = useSearchParams();
  const bruto = params.get('v') ?? '';
  const visao: Visao = (VALIDAS.has(bruto) ? bruto : 'dre') as Visao;

  return (
    <div className="fade-in">
      <PageHeader icon={<Icons.chart size={19} />} title="Relatórios" subtitle={LEGENDA[visao]} />
      <Segmented
        ariaLabel="Visões de relatórios"
        segmentos={SEGMENTOS}
        valor={visao}
        onChange={(v) => setParams(v === 'dre' ? {} : { v }, { replace: true })}
      />
      {visao === 'dre' && <DRE embutido />}
      {visao === 'consolidado' && <Relatorios embutido />}
      {visao === 'centros' && <CentrosCusto embutido />}
    </div>
  );
}
