import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';

export type EscopoCategoria = 'estoque' | 'despesa' | 'receita' | 'fornecedor' | 'outro';

export interface Categoria {
  id: string;
  escopo: EscopoCategoria;
  tipoEstoqueId: string | null;
  categoriaPaiId: string | null;
  nome: string;
  corHex: string | null;
  ordem: number;
  ativo: boolean;
}

const DEFAULTS: Record<EscopoCategoria, string[]> = {
  estoque: [],
  despesa: ['Fixas', 'Variáveis', 'Fornecedores', 'Impostos'],
  receita: ['Vendas', 'Serviços', 'Outros'],
  // Fallback só para grupo sem categorias cadastradas — genérico de propósito:
  // o ramo do cliente vem das categorias que ele cadastra, não daqui.
  fornecedor: ['Mercadoria', 'Insumos', 'Embalagens', 'Serviços', 'Outros'],
  outro: [],
};

/**
 * Categorias do grupo por escopo, já separando raízes de subcategorias.
 * Se o grupo não tiver cadastrado nenhuma raiz, devolve a lista default.
 *
 * Quando `tipoEstoqueId` é informado (escopo='estoque'), filtra só desse tipo.
 */
export function useCategorias(escopo: EscopoCategoria, tipoEstoqueId?: string) {
  const enabled = escopo !== 'estoque' || !!tipoEstoqueId;

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'categorias', escopo, tipoEstoqueId ?? null],
    queryFn: async () =>
      (
        await api.get<Categoria[]>('/admin/categorias', {
          params: { escopo, tipoEstoqueId },
        })
      ).data,
    enabled,
    staleTime: 60_000,
  });

  const ativas = (data ?? []).filter((c) => c.ativo);
  const raizes = ativas.filter((c) => !c.categoriaPaiId);
  const nomes = raizes.length > 0 ? raizes.map((c) => c.nome) : DEFAULTS[escopo];

  /** Nomes das subcategorias de uma categoria raiz (pelo nome). */
  const subcategoriasDe = (nomeRaiz: string): string[] => {
    const raiz = raizes.find((c) => c.nome === nomeRaiz);
    if (!raiz) return [];
    return ativas.filter((c) => c.categoriaPaiId === raiz.id).map((c) => c.nome);
  };

  return {
    /** nomes das categorias raiz, prontos para `<Select options={...}>` */
    nomes,
    /** categorias raiz completas (id, cor) — quando renderizar badge tonal */
    categorias: raizes,
    /** todas as categorias ativas (raízes + subcategorias) */
    todas: ativas,
    /** subcategorias (nomes) de uma categoria raiz pelo nome */
    subcategoriasDe,
    /** true se está usando os defaults (grupo ainda não cadastrou nenhuma) */
    usandoDefaults: raizes.length === 0,
    isLoading,
  };
}
