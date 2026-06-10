import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { Badge, Button, Card, Input } from '../../ui/primitives';
import { Modal, ConfirmDialog } from '../../ui/Modal';
import { Icons } from '../../ui/icons';

type Papel = 'operador' | 'supervisor' | 'gerente' | 'administrador';
interface Operador { id: string; nome: string; codigo: string; ativo: boolean; papel: Papel; supervisor: boolean; empresas: { id: string; nome: string }[] }
interface Empresa { id: string; nome: string }
interface Resp { operadores: Operador[]; empresas: Empresa[] }

const PAPEIS: { v: Papel; t: string; d: string }[] = [
  { v: 'operador', t: 'Operador', d: 'Vende, imprime, sangria/suprimento, fecha caixa' },
  { v: 'supervisor', t: 'Supervisor', d: '+ autoriza desconto, cancelamento, reabrir caixa, diferença' },
  { v: 'gerente', t: 'Gerente', d: '+ relatórios e visão financeira/produtos/usuários' },
  { v: 'administrador', t: 'Administrador', d: '+ edita produtos, financeiro e usuários' },
];

const vazio = { nome: '', codigo: '', pin: '', empresaIds: [] as string[], papel: 'operador' as Papel };

export function OperadoresTab() {
  const qc = useQueryClient();
  const [novo, setNovo] = useState(false);
  const [form, setForm] = useState(vazio);
  const [erro, setErro] = useState<string | null>(null);
  const [excluir, setExcluir] = useState<Operador | null>(null);

  const q = useQuery({ queryKey: ['admin', 'operadores'], queryFn: async () => (await api.get<Resp>('/admin/operadores')).data });
  const operadores = q.data?.operadores ?? [];
  const empresas = q.data?.empresas ?? [];

  const invalidate = () => qc.invalidateQueries({ queryKey: ['admin', 'operadores'] });

  const criar = useMutation({
    mutationFn: async () => (await api.post('/admin/operadores', form)).data,
    onSuccess: () => { setNovo(false); setForm(vazio); invalidate(); },
    onError: (e: unknown) => setErro((e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Falha ao criar.'),
  });
  const toggle = useMutation({
    mutationFn: async (o: Operador) => (await api.put(`/admin/operadores/${o.id}`, { ativo: !o.ativo })).data,
    onSuccess: invalidate,
  });
  const remover = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/admin/operadores/${id}`)).data,
    onSuccess: () => { setExcluir(null); invalidate(); },
  });

  function abrir() { setForm(vazio); setErro(null); setNovo(true); }
  function submit() {
    setErro(null);
    if (form.nome.trim().length < 2) return setErro('Informe o nome.');
    if (form.codigo.trim().length < 2) return setErro('Informe o código.');
    if (form.pin.trim().length < 4) return setErro('PIN de 4 a 12 dígitos.');
    if (form.empresaIds.length === 0) return setErro('Selecione ao menos uma loja.');
    criar.mutate();
  }
  function toggleEmpresa(id: string) {
    setForm((f) => ({ ...f, empresaIds: f.empresaIds.includes(id) ? f.empresaIds.filter((x) => x !== id) : [...f.empresaIds, id] }));
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>Operadores de caixa (PDV)</div>
          <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>Quem opera o caixa entra no PDV com código + PIN. Cada venda fica vinculada ao operador.</div>
        </div>
        <Button icon={<Icons.plus size={13} />} variant="primary" onClick={abrir} style={{ marginLeft: 'auto' }}>Novo operador</Button>
      </div>

      {q.isLoading && <Card><div style={{ color: 'var(--fg-3)', fontSize: 12.5 }}>Carregando…</div></Card>}

      <Card padding={0}>
        {operadores.length === 0 && !q.isLoading && <div style={{ padding: 40, textAlign: 'center', color: 'var(--fg-3)', fontSize: 12.5 }}>Nenhum operador cadastrado.</div>}
        {operadores.map((o, i) => (
          <div key={o.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderBottom: i < operadores.length - 1 ? '1px solid var(--bd-1)' : 'none' }}>
            <div style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: 'var(--accent)', fontFamily: 'monospace' }}>{o.codigo}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 600 }}>{o.nome}</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 3 }}>
                {o.empresas.map((e) => <Badge key={e.id} tone="info">{e.nome}</Badge>)}
              </div>
            </div>
            {o.papel !== 'operador' && <Badge tone="warning">{PAPEIS.find((p) => p.v === o.papel)?.t ?? o.papel}</Badge>}
            <Badge tone={o.ativo ? 'success' : 'neutral'} dot>{o.ativo ? 'Ativo' : 'Inativo'}</Badge>
            <Button variant="ghost" size="iconSm" title={o.ativo ? 'Desativar' : 'Ativar'} onClick={() => toggle.mutate(o)}><Icons.check size={12} /></Button>
            <Button variant="ghost" size="iconSm" title="Excluir" onClick={() => setExcluir(o)}><Icons.trash size={12} /></Button>
          </div>
        ))}
      </Card>

      <Modal open={novo} onClose={() => setNovo(false)} title="Novo operador" subtitle="Acesso ao caixa do PDV">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Campo label="Nome"><Input value={form.nome} onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))} placeholder="Nome do operador" /></Campo>
          <div style={{ display: 'flex', gap: 10 }}>
            <Campo label="Código (login)" style={{ flex: 1 }}><Input value={form.codigo} onChange={(e) => setForm((f) => ({ ...f, codigo: e.target.value }))} placeholder="Ex: 1001" /></Campo>
            <Campo label="PIN" style={{ flex: 1 }}><Input value={form.pin} onChange={(e) => setForm((f) => ({ ...f, pin: e.target.value }))} type="password" placeholder="4 a 12 dígitos" /></Campo>
          </div>
          <Campo label="Lojas autorizadas">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 200, overflow: 'auto' }}>
              {empresas.map((e) => (
                <label key={e.id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, border: `1px solid ${form.empresaIds.includes(e.id) ? 'var(--accent)' : 'var(--bd-1)'}`, background: 'var(--bg-0)', cursor: 'pointer', fontSize: 13 }}>
                  <input type="checkbox" checked={form.empresaIds.includes(e.id)} onChange={() => toggleEmpresa(e.id)} />
                  {e.nome}
                </label>
              ))}
              {empresas.length === 0 && <span style={{ color: 'var(--fg-3)', fontSize: 12 }}>Nenhuma loja no grupo.</span>}
            </div>
          </Campo>
          <Campo label="Papel (permissões)">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {PAPEIS.map((p) => (
                <label key={p.v} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 10px', borderRadius: 8, border: `1px solid ${form.papel === p.v ? 'var(--accent)' : 'var(--bd-1)'}`, background: 'var(--bg-0)', cursor: 'pointer', fontSize: 13 }}>
                  <input type="radio" name="papel" checked={form.papel === p.v} onChange={() => setForm((f) => ({ ...f, papel: p.v }))} style={{ marginTop: 2 }} />
                  <span><b>{p.t}</b><br /><span style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>{p.d}</span></span>
                </label>
              ))}
            </div>
          </Campo>
          {erro && <div style={{ background: 'var(--danger-soft)', color: 'var(--danger)', padding: '8px 10px', borderRadius: 7, fontSize: 12 }}>{erro}</div>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <Button onClick={() => setNovo(false)}>Cancelar</Button>
            <Button variant="primary" onClick={submit} disabled={criar.isPending}>{criar.isPending ? 'Criando…' : 'Criar operador'}</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!excluir}
        onClose={() => setExcluir(null)}
        onConfirm={() => { if (excluir) remover.mutate(excluir.id); }}
        title="Excluir operador"
        description={excluir ? `Remover "${excluir.nome}" (${excluir.codigo})? Ele não poderá mais abrir o caixa.` : ''}
        confirmLabel="Excluir"
        loading={remover.isPending}
      />
    </div>
  );
}

function Campo({ label, children, style }: { label: string; children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, ...style }}>
      <label style={{ fontSize: 11, color: 'var(--fg-3)', fontWeight: 600 }}>{label}</label>
      {children}
    </div>
  );
}
