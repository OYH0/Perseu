import { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, PageHeader, Tabela } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

interface BackupItem {
  id: string;
  createdAt: string;
  tamanhoBytes: number;
  versao: number;
  criadoPorNome: string | null;
  totalRegistros: number;
  totais: Record<string, number>;
}

function kb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function dataHora(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** Baixa um endpoint protegido como arquivo (blob + click). */
async function baixar(url: string, fallback: string) {
  const res = await api.get(url, { responseType: 'blob' });
  const cd = res.headers['content-disposition'] as string | undefined;
  const nome = cd?.match(/filename="?([^"]+)"?/)?.[1] ?? fallback;
  const href = URL.createObjectURL(res.data as Blob);
  const a = document.createElement('a');
  a.href = href; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(href);
}

export function Backups() {
  const { empresaSelecionada, recarregarEmpresas } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const ehMaster = empresaSelecionada?.papel === 'master';
  const qc = useQueryClient();
  const importRef = useRef<HTMLInputElement>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'danger'; texto: string } | null>(null);

  const histQ = useQuery({
    queryKey: ['backups', empresaId],
    queryFn: async () => (await api.get<BackupItem[]>('/backups', { params: { empresaId } })).data,
    enabled: !!empresaId,
  });
  const invalidar = () => qc.invalidateQueries({ queryKey: ['backups'] });
  const erroMsg = (e: unknown) => (e as { response?: { data?: { error?: string } } }).response?.data?.error ?? 'Falha na operação';

  const gerar = useMutation({
    mutationFn: async () => (await api.post('/backups', { empresaId })).data,
    onSuccess: (d) => { setFeedback({ tone: 'success', texto: `Backup gerado: ${d.totalRegistros} registros.` }); invalidar(); },
    onError: (e) => setFeedback({ tone: 'danger', texto: erroMsg(e) }),
  });

  // A restauração CRIA uma empresa. A lista do seletor vem do JWT/localStorage, então
  // sem recarregar as claims a empresa nova não aparecia — o master lia "troque a
  // empresa ativa", não a encontrava, e restaurava de novo, duplicando a empresa.
  const restaurar = useMutation({
    mutationFn: async (backupId: string) => (await api.post('/backups/importar', { backupId })).data,
    onSuccess: async (d) => {
      await recarregarEmpresas().catch(() => undefined);
      invalidar();
      setFeedback({ tone: 'success', texto: `Restaurado em uma nova empresa (${d.totalRegistros} registros). Ela já aparece no seletor de empresa.` });
    },
    onError: (e) => setFeedback({ tone: 'danger', texto: erroMsg(e) }),
  });

  const excluir = useMutation({
    mutationFn: async (id: string) => (await api.delete(`/backups/${id}`)).data,
    onSuccess: invalidar,
    onError: (e) => setFeedback({ tone: 'danger', texto: erroMsg(e) }),
  });

  const importarArquivo = useMutation({
    mutationFn: async (conteudo: string) => (await api.post('/backups/importar', { conteudo })).data,
    onSuccess: async (d) => {
      await recarregarEmpresas().catch(() => undefined);
      invalidar();
      setFeedback({ tone: 'success', texto: `Backup importado → nova empresa (${d.totalRegistros} registros). Ela já aparece no seletor de empresa.` });
    },
    onError: (e) => setFeedback({ tone: 'danger', texto: erroMsg(e) }),
  });

  // O nginx corta em 64MB, mas o readAsText já teria travado a aba antes disso.
  // O LogoUploader valida tamanho; este não validava nada.
  const LIMITE_IMPORT_MB = 32;

  function aoEnviarArquivo(file: File) {
    if (file.size > LIMITE_IMPORT_MB * 1024 * 1024) {
      alert(`Arquivo muito grande (${(file.size / 1024 / 1024).toFixed(1)} MB). O limite é ${LIMITE_IMPORT_MB} MB.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => importarArquivo.mutate(String(reader.result ?? ''));
    reader.onerror = () => alert('Não foi possível ler o arquivo.');
    reader.readAsText(file, 'utf-8');
  }

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.shield size={19} />}
        title="Backup e Restauração"
        subtitle={`${empresaSelecionada?.nome ?? 'Empresa'} · exporte e restaure os dados da empresa`}
        actions={
          <>
            {ehMaster && (
              <>
                <input ref={importRef} type="file" accept=".json" style={{ display: 'none' }}
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) aoEnviarArquivo(f); if (importRef.current) importRef.current.value = ''; }} />
                <Button variant="ghost" icon={<Icons.box size={13} />} onClick={() => importRef.current?.click()} disabled={importarArquivo.isPending}>
                  Importar arquivo
                </Button>
              </>
            )}
            <Button variant="primary" icon={<Icons.download size={13} />} onClick={() => gerar.mutate()} disabled={gerar.isPending}>
              {gerar.isPending ? 'Gerando…' : 'Gerar backup'}
            </Button>
          </>
        }
      />

      {feedback && (
        <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 6, fontSize: 14, background: feedback.tone === 'success' ? 'var(--success-soft)' : 'var(--danger-soft)', color: feedback.tone === 'success' ? 'var(--success)' : 'var(--danger)' }}>
          {feedback.texto}
        </div>
      )}

      <Card padding={14} style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 14, color: 'var(--fg-2)', lineHeight: 1.6 }}>
          O backup captura <b>todas as entidades operacionais</b> da empresa (financeiro, estoque, pedidos, CRM, conciliação, centros de custo).
          A restauração é <b>não-destrutiva</b>: cria uma <b>nova empresa</b> com os dados — nada é sobrescrito. Apenas master/admin têm acesso; a restauração é exclusiva do master.
        </div>
      </Card>

      <Card padding={0}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--bd-1)', fontSize: 15, fontWeight: 600 }}>Histórico de backups</div>
        {histQ.isLoading ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--fg-3)' }}>Carregando…</div>
        ) : (histQ.data?.length ?? 0) === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--fg-3)', fontSize: 14 }}>Nenhum backup ainda. Clique em “Gerar backup”.</div>
        ) : (
          <Tabela>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--bd-1)', color: 'var(--fg-3)', fontSize: 13, textTransform: 'uppercase' }}>
                <th style={th}>Data</th>
                <th style={th}>Registros</th>
                <th style={th}>Tamanho</th>
                <th style={th}>Por</th>
                <th style={{ ...th, textAlign: 'right' }}>Ações</th>
              </tr>
            </thead>
            <tbody>
              {histQ.data!.map((b) => (
                <tr key={b.id} style={{ borderBottom: '1px solid var(--bd-1)' }}>
                  <td style={td}><span className="mono tabular" style={{ color: 'var(--fg-1)' }}>{dataHora(b.createdAt)}</span></td>
                  <td style={td}><Badge tone="info">{b.totalRegistros}</Badge></td>
                  <td style={td}><span className="mono tabular" style={{ color: 'var(--fg-2)' }}>{kb(b.tamanhoBytes)}</span></td>
                  <td style={td}><span style={{ color: 'var(--fg-3)', fontSize: 13 }}>{b.criadoPorNome ?? '—'}</span></td>
                  <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <Button variant="ghost" onClick={() => baixar(`/backups/${b.id}/download?formato=json`, 'backup.json')}>JSON</Button>
                    <Button variant="ghost" onClick={() => baixar(`/backups/${b.id}/download?formato=zip`, 'backup.zip')}>ZIP</Button>
                    {ehMaster && (
                      <Button variant="ghost" onClick={() => { if (window.confirm('Restaurar este backup em uma NOVA empresa?')) restaurar.mutate(b.id); }} disabled={restaurar.isPending}>Restaurar</Button>
                    )}
                    <Button variant="ghost" onClick={() => { if (window.confirm('Excluir este backup do histórico?')) excluir.mutate(b.id); }} style={{ color: 'var(--danger)' }}>Excluir</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Tabela>
        )}
      </Card>
    </div>
  );
}

const th: React.CSSProperties = { padding: '9px 16px', textAlign: 'left', fontWeight: 600 };
const td: React.CSSProperties = { padding: '10px 16px' };
