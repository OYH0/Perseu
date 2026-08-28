import { useSearchParams } from 'react-router-dom';
import { PageHeader } from '../../ui/primitives';
import { Icons } from '../../ui/icons';
import { Segmented, type SegmentoDef } from '../../ui/Segmented';
import { ContasPagar } from '../ContasPagar';
import { ContasReceber } from '../ContasReceber';
import { Despesas } from '../Despesas';
import { Receitas } from '../Receitas';

type Visao = 'a-pagar' | 'a-receber' | 'despesas' | 'receitas';

const SEGMENTOS: SegmentoDef<Visao>[] = [
  { id: 'a-pagar', label: 'A pagar' },
  { id: 'a-receber', label: 'A receber' },
  { id: 'despesas', label: 'Todas as despesas' },
  { id: 'receitas', label: 'Todas as receitas' },
];

/** O que cada visão responde — vira subtítulo, para o segmento não ficar mudo. */
const LEGENDA: Record<Visao, string> = {
  'a-pagar': 'O que vence e o que está vencido — para pagar hoje',
  'a-receber': 'O que entra e o que está atrasado — para cobrar hoje',
  despesas: 'Todos os lançamentos de saída, pagos ou não',
  receitas: 'Todos os lançamentos de entrada, recebidos ou não',
};

const VALIDAS = new Set<string>(SEGMENTOS.map((s) => s.id));

/**
 * Um destino só para as quatro visões do mesmo dado.
 *
 * Antes eram quatro itens de sidebar — e dois deles batiam no MESMO endpoint:
 * "Contas a Pagar" e "Despesas" são `/despesas` com filtros diferentes, assim como
 * "Contas a Receber" e "Receitas" são `/receitas`. O menu obrigava o usuário a
 * decidir "isto é uma despesa ou uma conta a pagar?" antes de conseguir agir.
 *
 * A visão fica na URL (`?v=`) para que link, refresh e voltar funcionem, e o
 * cabeçalho é daqui: as telas filhas entram com `embutido` para não repetir título.
 */
export function ContasShell() {
  const [params, setParams] = useSearchParams();
  const bruto = params.get('v') ?? '';
  const visao: Visao = (VALIDAS.has(bruto) ? bruto : 'a-pagar') as Visao;
  const entrada = visao === 'a-receber' || visao === 'receitas';

  return (
    <div className="fade-in">
      <PageHeader
        icon={entrada ? <Icons.dollar size={19} /> : <Icons.creditCard size={19} />}
        title="Contas"
        subtitle={LEGENDA[visao]}
        accent={entrada ? 'var(--success)' : 'var(--danger)'}
      />
      <Segmented
        ariaLabel="Visões de contas"
        segmentos={SEGMENTOS}
        valor={visao}
        onChange={(v) => setParams(v === 'a-pagar' ? {} : { v }, { replace: true })}
      />
      {visao === 'a-pagar' && <ContasPagar embutido />}
      {visao === 'a-receber' && <ContasReceber embutido />}
      {visao === 'despesas' && <Despesas embutido />}
      {visao === 'receitas' && <Receitas embutido />}
    </div>
  );
}
