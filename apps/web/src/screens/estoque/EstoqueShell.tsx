import { Link, Navigate, useParams } from 'react-router-dom';
import { useGrupo } from '../../grupo/GrupoContext';
import { Icons } from '../../ui/icons';
import { PageHeader } from '../../ui/primitives';
import { EstoqueDinamico } from '../EstoqueDinamico';

/**
 * Um destino "Estoque" com os tipos como filtro.
 *
 * Antes cada TipoEstoque cadastrado pelo master virava um item de sidebar: a
 * navegação crescia junto com o cadastro (5 tipos = 5 linhas de menu; 15 tipos =
 * 15). Aqui o tipo volta a ser o que é — um recorte do estoque —, e a sidebar
 * para de depender de dado do cliente.
 *
 * Cada tipo continua tendo URL própria (`/estoque/:slug`): são recursos
 * diferentes, então isto é navegação de verdade, só apresentada como filtro.
 */
export function EstoqueShell() {
  const { slug = '' } = useParams<{ slug: string }>();
  const { grupo, carregando } = useGrupo();

  const tipos = (grupo?.tiposEstoque ?? [])
    .filter((t) => t.ativo)
    .sort((a, b) => a.ordem - b.ordem);

  // Sem slug na URL: cai no primeiro tipo do grupo.
  if (!slug) {
    if (carregando) return null;
    const primeiro = tipos[0];
    if (!primeiro) {
      return (
        <div style={{ padding: '48px 0', textAlign: 'center', color: 'var(--fg-3)', fontSize: 13 }}>
          Nenhum tipo de estoque cadastrado. O master cria os tipos em{' '}
          <Link to="/master" style={{ color: 'var(--accent)' }}>Administração do Grupo</Link>.
        </div>
      );
    }
    return <Navigate to={`/estoque/${primeiro.slug}`} replace />;
  }

  const atual = tipos.find((t) => t.slug === slug);
  const IconeAtual = (atual?.icone && atual.icone in Icons ? Icons[atual.icone as keyof typeof Icons] : Icons.package);

  return (
    <div className="fade-in">
      <PageHeader
        icon={<IconeAtual size={19} />}
        title="Estoque"
        subtitle={atual ? `${atual.nome} — itens, saldo e mínimo` : 'Itens, saldo e mínimo'}
        accent={atual?.corHex ?? undefined}
      />
      {tipos.length > 1 && (
        <div
          role="tablist"
          aria-label="Tipos de estoque"
          style={{
            display: 'flex',
            gap: 2,
            padding: 3,
            marginBottom: 16,
            background: 'var(--bg-2)',
            border: '1px solid var(--bd-1)',
            borderRadius: 'var(--r-md)',
            width: 'fit-content',
            maxWidth: '100%',
            overflowX: 'auto',
          }}
        >
          {tipos.map((t) => {
            const ativo = t.slug === slug;
            const Icone = (t.icone && t.icone in Icons ? Icons[t.icone as keyof typeof Icons] : Icons.package);
            return (
              <Link
                key={t.slug}
                to={`/estoque/${t.slug}`}
                role="tab"
                aria-selected={ativo}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '7px 13px',
                  borderRadius: 'var(--r-sm)',
                  background: ativo ? 'var(--bg-0)' : 'transparent',
                  boxShadow: ativo ? '0 1px 2px rgb(0 0 0 / 0.18)' : 'none',
                  color: ativo ? 'var(--fg-0)' : 'var(--fg-3)',
                  fontSize: 13,
                  fontWeight: ativo ? 600 : 500,
                  textDecoration: 'none',
                  whiteSpace: 'nowrap',
                }}
              >
                <Icone size={14} color={t.corHex ?? undefined} />
                {t.nome}
              </Link>
            );
          })}
        </div>
      )}
      <EstoqueDinamico embutido />
    </div>
  );
}
