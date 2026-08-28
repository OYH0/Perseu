import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../ui/primitives';
import { Icons } from '../../ui/icons';
import { Segmented, type SegmentoDef } from '../../ui/Segmented';
import { FluxoCaixa } from '../FluxoCaixa';
import { Conciliacao } from '../Conciliacao';

type Visao = 'fluxo' | 'conciliacao';

const SEGMENTOS: SegmentoDef<Visao>[] = [
  { id: 'fluxo', label: 'Projeção' },
  { id: 'conciliacao', label: 'Conciliação' },
];

const LEGENDA: Record<Visao, string> = {
  fluxo: 'Entradas e saídas projetadas — o saldo daqui para frente',
  conciliacao: 'Extrato do banco casado com os lançamentos do sistema',
};

/**
 * Tesouraria num destino só: projetar o caixa e casar o extrato do banco com os
 * lançamentos são partes do mesmo trabalho, e viviam como dois itens de menu.
 */
export function FluxoShell() {
  const [params, setParams] = useSearchParams();
  const visao: Visao = params.get('v') === 'conciliacao' ? 'conciliacao' : 'fluxo';

  return (
    <div className="fade-in">
      <PageHeader
        icon={visao === 'fluxo' ? <Icons.activity size={19} /> : <Icons.check size={19} />}
        title="Fluxo de Caixa"
        subtitle={LEGENDA[visao]}
      />
      <Segmented
        ariaLabel="Visões de tesouraria"
        segmentos={SEGMENTOS}
        valor={visao}
        onChange={(v) => setParams(v === 'fluxo' ? {} : { v }, { replace: true })}
      />
      {visao === 'fluxo' ? <FluxoCaixa embutido /> : <Conciliacao embutido />}
    </div>
  );
}
