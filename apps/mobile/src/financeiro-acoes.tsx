/**
 * Ações sobre lançamentos financeiros (paridade com a web): marcar despesa como
 * paga / receita como recebida, reabrir, marcar inadimplente e excluir.
 * Tudo via os endpoints existentes (PUT status / DELETE) — backend já suporta.
 */
import { Alert } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { useAuth } from './auth';
import { Icons } from './icons';
import { C } from './theme';
import { ActionSheet, type ActionItem } from './forms';
import type { Despesa, Receita } from './data';

function msgErro(e: unknown): string {
  const resp = (e as { response?: { data?: { error?: string }; status?: number } })?.response;
  if (resp?.data?.error) return resp.data.error;
  if (resp?.status === 403) return 'Sem permissão para esta ação.';
  return 'Não foi possível concluir. Tente novamente.';
}

export function DespesaAcoes({ despesa, onClose }: { despesa: Despesa | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { usuario } = useAuth();
  const podeExcluir = usuario?.papel !== 'staff';

  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ['despesas'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const status = useMutation({
    mutationFn: async (novo: string) => (await api.put(`/despesas/${despesa!.id}`, { status: novo })).data,
    onSuccess: () => { invalidar(); onClose(); },
    onError: (e) => Alert.alert('Erro', msgErro(e)),
  });
  const excluir = useMutation({
    mutationFn: async () => (await api.delete(`/despesas/${despesa!.id}`)).data,
    onSuccess: () => { invalidar(); onClose(); },
    onError: (e) => Alert.alert('Erro', msgErro(e)),
  });

  if (!despesa) return null;
  const paga = despesa.status === 'Pago';

  const actions: ActionItem[] = [];
  if (!paga) actions.push({ label: 'Marcar como paga', desc: 'Quita esta despesa', tone: 'success', icon: <Icons.check size={17} color={C.success} />, loading: status.isPending, onPress: () => status.mutate('Pago') });
  else actions.push({ label: 'Reabrir (pendente)', desc: 'Volta para em aberto', tone: 'warning', icon: <Icons.refresh size={17} color={C.warning} />, loading: status.isPending, onPress: () => status.mutate('Pendente') });
  if (podeExcluir) actions.push({ label: 'Excluir', desc: 'Remove o lançamento', tone: 'danger', icon: <Icons.trash size={17} color={C.danger} />, loading: excluir.isPending, onPress: () => confirmar('Excluir despesa', despesa.descricao, () => excluir.mutate()) });

  return <ActionSheet open onClose={onClose} title={despesa.descricao} subtitle={`${despesa.categoria} · ${despesa.status}`} actions={actions} />;
}

export function ReceitaAcoes({ receita, onClose }: { receita: Receita | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { usuario } = useAuth();
  const podeExcluir = usuario?.papel !== 'staff';

  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ['receitas'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const status = useMutation({
    mutationFn: async (novo: string) => (await api.put(`/receitas/${receita!.id}`, { status: novo })).data,
    onSuccess: () => { invalidar(); onClose(); },
    onError: (e) => Alert.alert('Erro', msgErro(e)),
  });
  const excluir = useMutation({
    mutationFn: async () => (await api.delete(`/receitas/${receita!.id}`)).data,
    onSuccess: () => { invalidar(); onClose(); },
    onError: (e) => Alert.alert('Erro', msgErro(e)),
  });

  if (!receita) return null;
  const recebida = receita.status === 'Recebida';

  const actions: ActionItem[] = [];
  if (!recebida) actions.push({ label: 'Marcar como recebida', desc: 'Confirma o recebimento', tone: 'success', icon: <Icons.check size={17} color={C.success} />, loading: status.isPending, onPress: () => status.mutate('Recebida') });
  else actions.push({ label: 'Reabrir (pendente)', desc: 'Volta para a receber', tone: 'warning', icon: <Icons.refresh size={17} color={C.warning} />, loading: status.isPending, onPress: () => status.mutate('Pendente') });
  if (!recebida) actions.push({ label: 'Marcar inadimplente', desc: 'Cliente não pagou', tone: 'danger', icon: <Icons.alertTri size={17} color={C.danger} />, loading: status.isPending, onPress: () => status.mutate('Inadimplente') });
  if (podeExcluir) actions.push({ label: 'Excluir', desc: 'Remove o lançamento', tone: 'danger', icon: <Icons.trash size={17} color={C.danger} />, loading: excluir.isPending, onPress: () => confirmar('Excluir receita', receita.descricao, () => excluir.mutate()) });

  return <ActionSheet open onClose={onClose} title={receita.descricao} subtitle={`${receita.categoria} · ${receita.status}`} actions={actions} />;
}

function confirmar(titulo: string, alvo: string, onOk: () => void) {
  Alert.alert(titulo, `Tem certeza que deseja excluir "${alvo}"?`, [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Excluir', style: 'destructive', onPress: onOk },
  ]);
}
