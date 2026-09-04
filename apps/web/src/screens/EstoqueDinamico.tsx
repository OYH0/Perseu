import { useState, useMemo } from 'react';
import { useParams, Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input, PageHeader, Select, tdStyle, thStyle, Tabela } from '../ui/primitives';
import { Modal, ConfirmDialog } from '../ui/Modal';
import { Icons } from '../ui/icons';
import { calcularInfoItem } from '@perseu/shared';
import { api, type Paginated } from '../lib/api';
import { useAuth } from '../auth/AuthContext';
import { useGrupo } from '../grupo/GrupoContext';
import { ItemEstoqueForm, type ItemEstoqueFormValues } from './estoque/ItemEstoqueForm';
import { AjusteModal, ExtratoModal } from './estoque/AjusteEstoque';

interface ItemEstoque {
  id: string;
  nome: string;
  categoria: string;
  unidadeId: string | null;
  quantidadeAtual: number;
  quantidadeMinima: number;
  custoUnitario: number;
  dataValidade: string | null;
  unidade?: { codigo: string } | null;
  gtin?: string | null;
  sku?: string | null;
  unidadeMedida?: string | null;
  marca?: string | null;
  imagemUrl?: string | null;
  imagemAutomatica?: boolean;
}

interface CategoriaDinamica {
  id: string;
  nome: string;
  corHex: string | null;
  ativo: boolean;
  tipoEstoqueId: string | null;
}

export function EstoqueDinamico({ embutido }: { embutido?: boolean } = {}) {
  const { slug = '' } = useParams<{ slug: string }>();
  const { empresaSelecionada, podeAcao } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const { grupo, carregando: grupoCarregando } = useGrupo();
  const qc = useQueryClient();

  const tipo = grupo?.tiposEstoque.find((t) => t.slug === slug && t.ativo);

  // Hooks SEMPRE chamados — early return só depois deles
  const [busca, setBusca] = useState('');
  const [status, setStatus] = useState<'Todos' | 'OK' | 'Baixo'>('Todos');
  const [novo, setNovo] = useState(false);
  const [editar, setEditar] = useState<ItemEstoque | null>(null);
  const [excluir, setExcluir] = useState<ItemEstoque | null>(null);
  const [movimentar, setMovimentar] = useState<{ item: ItemEstoque; tipo: 'entrada' | 'saida' } | null>(null);
  const [ajustar, setAjustar] = useState<ItemEstoque | null>(null);
  const [extrato, setExtrato] = useState<ItemEstoque | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['estoque', 'itens', slug, empresaId, busca, status],
    queryFn: async () =>
      (
        await api.get<Paginated<ItemEstoque>>('/estoque/itens', {
          params: {
            empresaId,
            tipoEstoque: slug,
            status: status !== 'Todos' ? status : undefined,
            busca: busca.length >= 2 ? busca : undefined,
            pageSize: 200,
          },
        })
      ).data,
    enabled: !!empresaId && !!slug,
  });

  // categorias do tipo (dinâmicas, vindo do banco)
  const categoriasQuery = useQuery({
    queryKey: ['admin', 'categorias', 'estoque', tipo?.id],
    queryFn: async () =>
      (
        await api.get<CategoriaDinamica[]>('/admin/categorias', {
          params: { escopo: 'estoque', tipoEstoqueId: tipo?.id },
        })
      ).data,
    enabled: !!tipo?.id,
  });

  // Estoque alimenta os KPIs da Visão Geral (o mobile já fazia os dois).
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['estoque'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const criar = useMutation({
    mutationFn: async (v: ItemEstoqueFormValues) =>
      (
        await api.post('/estoque/itens', {
          empresaId,
          tipoEstoque: slug,
          nome: v.nome,
          categoria: v.categoria,
          unidadeId: v.unidadeId,
          quantidadeAtual: Number(v.quantidadeAtual),
          quantidadeMinima: Number(v.quantidadeMinima),
          custoUnitario: Number(v.custoUnitario),
          dataValidade: v.dataValidade || undefined,
          gtin: v.gtin?.trim() || null,
          sku: v.sku?.trim() || null,
          unidadeMedida: v.unidadeMedida?.trim() || null,
          marca: v.marca?.trim() || null,
        })
      ).data,
    onSuccess: () => {
      setNovo(false);
      invalidate();
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: string } } };
      alert(e.response?.data?.error ?? 'Erro ao criar');
    },
  });

  const atualizar = useMutation({
    mutationFn: async ({ id, v }: { id: string; v: ItemEstoqueFormValues }) =>
      (
        await api.put(`/estoque/itens/${id}`, {
          nome: v.nome,
          categoria: v.categoria,
          unidadeId: v.unidadeId,
          quantidadeMinima: Number(v.quantidadeMinima),
          custoUnitario: Number(v.custoUnitario),
          dataValidade: v.dataValidade || undefined,
          gtin: v.gtin?.trim() || null,
          sku: v.sku?.trim() || null,
          unidadeMedida: v.unidadeMedida?.trim() || null,
          marca: v.marca?.trim() || null,
        })
      ).data,
    onSuccess: () => {
      setEditar(null);
      invalidate();
    },
  });

  const remover = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/estoque/itens/${id}`)).data,
    onSuccess: () => {
      setExcluir(null);
      invalidate();
    },
  });

  const mover = useMutation({
    mutationFn: async ({ itemId, tipo: t, quantidade }: { itemId: string; tipo: 'entrada' | 'saida'; quantidade: number }) =>
      (
        await api.post('/estoque/movimentacoes', {
          itemId,
          tipo: t,
          quantidade,
          data: new Date().toISOString(),
          responsavel: 'manual',
        })
      ).data,
    onSuccess: () => {
      setMovimentar(null);
      invalidate();
    },
    onError: (err: unknown) => {
      const e = err as { response?: { data?: { error?: string } } };
      alert(e.response?.data?.error ?? 'Erro');
    },
  });

  const categoriasNomes = useMemo(
    () => (categoriasQuery.data ?? []).filter((c) => c.ativo).map((c) => c.nome),
    [categoriasQuery.data],
  );

  const itens = data?.data ?? [];
  const baixos = itens.filter((i) => Number(i.quantidadeAtual) < Number(i.quantidadeMinima)).length;

  // ── early return DEPOIS dos hooks ──
  if (grupoCarregando) {
    return <div style={{ padding: 48, color: 'var(--fg-3)' }}>Carregando configuração...</div>;
  }
  if (!tipo) {
    return <Navigate to="/inventario" replace />;
  }

  const IconC = (tipo.icone && (tipo.icone in Icons) ? Icons[tipo.icone as keyof typeof Icons] : Icons.package);
  const accent = tipo.corHex || undefined;

  return (
    <div className="fade-in">
      <PageHeader compacto={embutido}
        icon={<IconC size={19} />}
        title={tipo.nome}
        subtitle={tipo.plural ?? `Itens cadastrados em ${tipo.nome}`}
        accent={accent}
        actions={
          podeAcao('estoque', 'criar') ? (
            <Button icon={<Icons.plus size={13} />} variant="primary" onClick={() => setNovo(true)}>
              Novo item
            </Button>
          ) : undefined
        }
      />

      <div style={{ display: 'flex', gap: 10, marginBottom: 12, alignItems: 'center' }}>
        <Badge tone="info">{itens.length} itens</Badge>
        {baixos > 0 && <Badge tone="danger">{baixos} baixo estoque</Badge>}
        <div style={{ flex: 1 }} />
        <Input
          icon={<Icons.search size={13} />}
          placeholder="Buscar item..."
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          style={{ width: 240 }}
        />
        <Select
          value={status}
          options={['Todos', 'OK', 'Baixo']}
          onChange={(v) => setStatus(v as 'Todos' | 'OK' | 'Baixo')}
          style={{ width: 120 }}
        />
      </div>

      {isLoading && <Empty texto="Carregando..." />}
      {isError && <Empty texto={`Não foi possível carregar ${tipo.nome}`} />}
      {data && itens.length === 0 && (
        <Empty
          texto={
            categoriasNomes.length === 0
              ? `Cadastre categorias em Personalizar > Categorias antes de criar itens em ${tipo.nome}.`
              : `Nenhum item em ${tipo.nome} ainda. Clique em "Novo item" para começar.`
          }
        />
      )}

      {itens.length > 0 && tipo.layout === 'grid' && <GridLayout itens={itens} tipo={tipo} destacarZero={tipo.destacarZero} onEditar={setEditar} onExcluir={setExcluir} onAjustar={setAjustar} onExtrato={setExtrato} podeEditar={podeAcao('estoque', 'editar')} podeExcluir={podeAcao('estoque', 'excluir')} />}

      {itens.length > 0 && tipo.layout === 'tabela' && (
        <TabelaLayout
          itens={itens}
          tipo={tipo}
          onEditar={setEditar}
          onExcluir={setExcluir}
          onAjustar={setAjustar}
          onExtrato={setExtrato}
          podeEditar={podeAcao('estoque', 'editar')}
          podeExcluir={podeAcao('estoque', 'excluir')}
        />
      )}

      <Modal open={novo} onClose={() => setNovo(false)} title={`Novo item — ${tipo.nome}`}>
        <ItemEstoqueForm
          empresaId={empresaId}
          tipoEstoque={slug}
          categorias={categoriasNomes}
          exibirLocal={tipo.exibirLocal}
          exibirValidade={tipo.exigirValidade}
          onCancel={() => setNovo(false)}
          submitting={criar.isPending}
          onSubmit={(v) => criar.mutate(v)}
        />
      </Modal>

      <Modal open={!!editar} onClose={() => setEditar(null)} title={editar ? `Editar ${editar.nome}` : ''}>
        {editar && (
          <ItemEstoqueForm
            empresaId={empresaId}
            tipoEstoque={slug}
            itemId={editar.id}
            imagemUrl={editar.imagemUrl ?? null}
            imagemAutomatica={editar.imagemAutomatica}
            categorias={categoriasNomes}
            exibirLocal={tipo.exibirLocal}
            exibirValidade={tipo.exigirValidade}
            initial={{
              nome: editar.nome,
              categoria: editar.categoria,
              unidadeId: editar.unidadeId ?? undefined,
              gtin: editar.gtin ?? '',
              sku: editar.sku ?? '',
              unidadeMedida: editar.unidadeMedida ?? '',
              marca: editar.marca ?? '',
              quantidadeAtual: String(editar.quantidadeAtual),
              quantidadeMinima: String(editar.quantidadeMinima),
              custoUnitario: String(editar.custoUnitario),
              dataValidade: editar.dataValidade ?? undefined,
            }}
            onCancel={() => setEditar(null)}
            submitting={atualizar.isPending}
            onSubmit={(v) => atualizar.mutate({ id: editar.id, v })}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={!!excluir}
        title="Excluir item"
        description={excluir ? `Confirma exclusão de "${excluir.nome}"? Esta ação não pode ser desfeita.` : ''}
        onConfirm={() => {
          if (excluir) remover.mutate(excluir.id);
        }}
        onClose={() => setExcluir(null)}
      />

      <Modal open={!!movimentar} onClose={() => setMovimentar(null)} title={movimentar ? `${movimentar.tipo === 'entrada' ? 'Entrada' : 'Saída'} — ${movimentar.item.nome}` : ''}>
        {movimentar && (
          <MoverForm
            onCancel={() => setMovimentar(null)}
            submitting={mover.isPending}
            onSubmit={(qtd) => mover.mutate({ itemId: movimentar.item.id, tipo: movimentar.tipo, quantidade: qtd })}
          />
        )}
      </Modal>

      <AjusteModal item={ajustar} onClose={() => setAjustar(null)} />
      <ExtratoModal item={extrato} onClose={() => setExtrato(null)} />
    </div>
  );
}

function Empty({ texto }: { texto: string }) {
  return (
    <Card padding={48}>
      <div style={{ textAlign: 'center', color: 'var(--fg-3)', fontSize: 14 }}>{texto}</div>
    </Card>
  );
}

function MoverForm({
  onCancel,
  onSubmit,
  submitting,
}: {
  onCancel: () => void;
  onSubmit: (q: number) => void;
  submitting?: boolean;
}) {
  const [qtd, setQtd] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const n = Number(qtd);
        if (n > 0) onSubmit(n);
      }}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ fontSize: 13, color: 'var(--fg-3)', textTransform: 'uppercase' }}>Quantidade</span>
        <Input
          type="number"
          value={qtd}
          onChange={(e) => setQtd(e.target.value)}
          style={{ width: '100%' }}
          required
        />
      </label>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <Button variant="ghost" type="button" onClick={onCancel}>
          Cancelar
        </Button>
        <Button variant="primary" type="submit" disabled={submitting}>
          {submitting ? 'Salvando…' : 'Confirmar'}
        </Button>
      </div>
    </form>
  );
}

interface ItemLayoutProps {
  itens: ItemEstoque[];
  tipo: { destacarZero: boolean; exibirLocal: boolean };
  onEditar: (i: ItemEstoque) => void;
  onExcluir: (i: ItemEstoque) => void;
  onAjustar: (i: ItemEstoque) => void;
  onExtrato: (i: ItemEstoque) => void;
  podeEditar: boolean;
  podeExcluir: boolean;
}

function TabelaLayout({ itens, tipo, onEditar, onExcluir, onAjustar, onExtrato, podeEditar, podeExcluir }: ItemLayoutProps) {
  return (
    <Card padding={0}>
      <Tabela>
        <thead>
          <tr style={{ background: 'var(--bg-0)', borderBottom: '1px solid var(--bd-1)' }}>
            <th style={thStyle}>Item</th>
            <th style={thStyle}>Categoria</th>
            {tipo.exibirLocal && <th style={thStyle}>Local</th>}
            <th style={{ ...thStyle, textAlign: 'right' }}>Quantidade</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Mínimo</th>
            <th style={thStyle}>Status</th>
            <th style={thStyle}>Estoque</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Ações</th>
          </tr>
        </thead>
        <tbody>
          {itens.map((it, i) => {
            const qtd = Number(it.quantidadeAtual);
            const min = Number(it.quantidadeMinima);
            const info = calcularInfoItem(qtd, min);
            const corQtd =
              tipo.destacarZero && qtd === 0
                ? 'var(--danger)'
                : info.status === 'Baixo'
                  ? 'var(--warning)'
                  : 'var(--fg-0)';
            return (
              <tr key={it.id} style={{ borderBottom: i < itens.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
                <td style={{ ...tdStyle, fontWeight: 500 }}>{it.nome}</td>
                <td style={tdStyle}>
                  <Badge tone="neutral">{it.categoria}</Badge>
                </td>
                {tipo.exibirLocal && (
                  <td style={tdStyle}>
                    {it.unidade?.codigo ? <Badge tone="info" dot>{it.unidade.codigo}</Badge> : '—'}
                  </td>
                )}
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular" style={{ fontWeight: 600, color: corQtd }}>
                    {qtd}
                  </span>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>
                  <span className="mono tabular" style={{ color: 'var(--fg-3)' }}>
                    {min}
                  </span>
                </td>
                <td style={tdStyle}>
                  <Badge tone={info.status === 'OK' ? 'success' : 'danger'} dot>
                    {info.status}
                  </Badge>
                </td>
                <td style={tdStyle}>
                  <div style={{ width: 80, height: 4, background: 'var(--bg-3)', borderRadius: 2 }}>
                    <div
                      style={{
                        width: `${info.percentual}%`,
                        height: '100%',
                        background:
                          info.cor === 'verde'
                            ? 'var(--success)'
                            : info.cor === 'amarelo'
                              ? 'var(--warning)'
                              : info.cor === 'vermelho'
                                ? 'var(--danger)'
                                : 'transparent',
                      }}
                    />
                  </div>
                </td>
                <td style={{ ...tdStyle, textAlign: 'right', whiteSpace: 'nowrap' }}>
                  {podeEditar && (
                    <Button variant="ghost" size="iconSm" title="Registrar perda/ajuste" onClick={() => onAjustar(it)}>
                      <Icons.trendingDown size={12} />
                    </Button>
                  )}
                  <Button variant="ghost" size="iconSm" title="Extrato / histórico" onClick={() => onExtrato(it)}>
                    <Icons.eye size={12} />
                  </Button>
                  {podeEditar && (
                    <Button variant="ghost" size="iconSm" title="Editar" onClick={() => onEditar(it)}>
                      <Icons.edit size={12} />
                    </Button>
                  )}
                  {podeExcluir && (
                    <Button variant="ghost" size="iconSm" title="Excluir" onClick={() => onExcluir(it)}>
                      <Icons.trash size={12} />
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </Tabela>
    </Card>
  );
}

function GridLayout({
  itens,
  tipo,
  destacarZero,
  onEditar,
  onExcluir,
  onAjustar,
  onExtrato,
  podeEditar,
  podeExcluir,
}: ItemLayoutProps & { destacarZero: boolean }) {
  void destacarZero;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 10 }}>
      {itens.map((it) => {
        const qtd = Number(it.quantidadeAtual);
        const min = Number(it.quantidadeMinima);
        const info = calcularInfoItem(qtd, min);
        const borderTop = info.status === 'OK' ? 'var(--success)' : 'var(--danger)';
        return (
          <Card key={it.id} padding={0} style={{ borderTop: `2px solid ${borderTop}` }}>
            <div style={{ padding: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 15, fontWeight: 600 }}>{it.nome}</div>
                  <div style={{ display: 'flex', gap: 4, marginTop: 5, flexWrap: 'wrap' }}>
                    <Badge tone="neutral">{it.categoria}</Badge>
                    {tipo.exibirLocal && it.unidade?.codigo && (
                      <Badge tone="info" dot>
                        {it.unidade.codigo}
                      </Badge>
                    )}
                    {info.status === 'Baixo' && <Badge tone="danger">Baixo</Badge>}
                  </div>
                </div>
              </div>
              <div style={{ height: 1, background: 'var(--bd-1)', margin: '12px -14px' }} />
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span
                  className="mono tabular"
                  style={{
                    fontSize: 28,
                    fontWeight: 600,
                    color: qtd === 0 ? 'var(--danger)' : info.status === 'Baixo' ? 'var(--warning)' : 'var(--fg-0)',
                  }}
                >
                  {qtd}
                </span>
                <span style={{ fontSize: 13, color: 'var(--fg-3)' }}>em estoque</span>
              </div>
              <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>
                Mínimo: <span className="mono">{min}</span>
              </div>
              <div style={{ marginTop: 8, height: 4, background: 'var(--bg-3)', borderRadius: 2 }}>
                <div
                  style={{
                    width: `${info.percentual}%`,
                    height: '100%',
                    background:
                      info.cor === 'verde'
                        ? 'var(--success)'
                        : info.cor === 'amarelo'
                          ? 'var(--warning)'
                          : info.cor === 'vermelho'
                            ? 'var(--danger)'
                            : 'transparent',
                  }}
                />
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 12 }}>
                {podeEditar && (
                  <Button size="sm" variant="default" style={{ flex: 1 }} onClick={() => onEditar(it)}>
                    Editar
                  </Button>
                )}
                {podeEditar && (
                  <Button variant="ghost" size="iconSm" title="Registrar perda/ajuste" onClick={() => onAjustar(it)}>
                    <Icons.trendingDown size={12} />
                  </Button>
                )}
                <Button variant="ghost" size="iconSm" title="Extrato" onClick={() => onExtrato(it)}>
                  <Icons.eye size={12} />
                </Button>
                {podeExcluir && (
                  <Button variant="ghost" size="iconSm" title="Excluir" onClick={() => onExcluir(it)}>
                    <Icons.trash size={12} />
                  </Button>
                )}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
