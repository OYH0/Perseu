import { PageHeader } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { useAuth } from '../auth/AuthContext';
import { FilaAprovacao } from './estoque/AjusteEstoque';

/**
 * Painel do dono/gestor: fila de ajustes de estoque (perdas/quebras) aguardando
 * homologação. Só admin/master veem (a rota é escondida no nav para staff).
 */
export function Aprovacoes() {
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.shield size={19} />}
        title="Aprovações de estoque"
        subtitle="Homologue ou recuse as baixas manuais solicitadas pela equipe"
      />
      {empresaId ? (
        <FilaAprovacao empresaId={empresaId} />
      ) : (
        <div style={{ padding: 32, color: 'var(--fg-3)', fontSize: 12 }}>Selecione uma empresa.</div>
      )}
    </div>
  );
}
