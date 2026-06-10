import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, Input } from '../../../ui/primitives';
import { Icons } from '../../../ui/icons';
import { api } from '../../../lib/api';

interface Grupo {
  id: string;
  nome: string;
  corAccent: string | null;
  slogan: string | null;
  logoUrl: string | null;
  modulosAtivos: string[];
}

const MODULOS_DISPONIVEIS = ['estoque', 'pedidos', 'financeiro', 'crm', 'rh', 'alertas'];

const CORES_SUGERIDAS = [
  { hex: '#F97316', nome: 'Laranja' },
  { hex: '#DC2626', nome: 'Vermelho' },
  { hex: '#F59E0B', nome: 'Âmbar' },
  { hex: '#10B981', nome: 'Esmeralda' },
  { hex: '#3B82F6', nome: 'Azul' },
  { hex: '#8B5CF6', nome: 'Violeta' },
  { hex: '#EC4899', nome: 'Rosa' },
];

export function BrandingTab() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'grupo'],
    queryFn: async () => (await api.get<Grupo>('/admin/grupo')).data,
  });

  const [nome, setNome] = useState('');
  const [corAccent, setCorAccent] = useState('');
  const [slogan, setSlogan] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [modulos, setModulos] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (data) {
      setNome(data.nome);
      setCorAccent(data.corAccent ?? '');
      setSlogan(data.slogan ?? '');
      setLogoUrl(data.logoUrl ?? '');
      setModulos(data.modulosAtivos ?? []);
    }
  }, [data]);

  const salvar = useMutation({
    mutationFn: async (patch: Partial<Grupo>) => (await api.patch<Grupo>('/admin/grupo', patch)).data,
    onSuccess: (resp) => {
      qc.setQueryData(['admin', 'grupo'], resp);
      setFeedback('Configuração salva');
      setTimeout(() => setFeedback(null), 3000);
    },
    onError: (e: unknown) => {
      const err = e as { response?: { data?: { error?: string } } };
      setFeedback(err.response?.data?.error ?? 'Erro ao salvar');
    },
  });

  const toggleModulo = (m: string) => {
    setModulos((arr) => (arr.includes(m) ? arr.filter((x) => x !== m) : [...arr, m]));
  };

  if (isLoading) return <Card padding={48}><Empty texto="Carregando..." /></Card>;
  if (!data) return <Card padding={48}><Empty texto="Grupo não encontrado." /></Card>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Card padding={0}>
        <CardHeader title="Identidade do grupo" subtitle="Aparece na sidebar e no topbar" />
        <div style={{ padding: 16, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Nome do grupo">
            <Input value={nome} onChange={(e) => setNome(e.target.value)} style={{ width: '100%' }} />
          </Field>
          <Field label="Slogan (opcional)">
            <Input
              value={slogan}
              onChange={(e) => setSlogan(e.target.value)}
              placeholder="Ex: Soluções em alimentação"
              style={{ width: '100%' }}
            />
          </Field>
          <div>
            <span style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500 }}>
              Logo do grupo
            </span>
            <LogoUploader logoUrl={logoUrl} onChange={setLogoUrl} />
          </div>
          <Field label="Cor de destaque (#hex)">
            <Input
              value={corAccent}
              onChange={(e) => setCorAccent(e.target.value)}
              placeholder="#F97316"
              style={{ width: '100%' }}
            />
          </Field>
        </div>
        <div style={{ padding: '0 16px 16px' }}>
          <div style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500, marginBottom: 6 }}>
            Cores sugeridas
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {CORES_SUGERIDAS.map((c) => (
              <button
                key={c.hex}
                type="button"
                onClick={() => setCorAccent(c.hex)}
                title={c.nome}
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 6,
                  background: c.hex,
                  border: corAccent.toLowerCase() === c.hex.toLowerCase() ? '2px solid var(--fg-0)' : '1px solid var(--bd-1)',
                  cursor: 'pointer',
                }}
              />
            ))}
          </div>
        </div>
      </Card>

      <Card padding={0}>
        <CardHeader title="Módulos ativos" subtitle="Ligue/desligue módulos para todos os usuários do grupo" />
        <div style={{ padding: 16, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {MODULOS_DISPONIVEIS.map((m) => {
            const active = modulos.includes(m);
            return (
              <button
                key={m}
                type="button"
                onClick={() => toggleModulo(m)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 12px',
                  border: '1px solid var(--bd-1)',
                  borderRadius: 6,
                  background: active ? 'var(--accent-soft)' : 'var(--bg-1)',
                  color: active ? 'var(--accent)' : 'var(--fg-2)',
                  fontSize: 12.5,
                  fontWeight: 500,
                  cursor: 'pointer',
                }}
              >
                {active ? <Icons.check size={11} /> : <Icons.x size={11} />}
                {m}
              </button>
            );
          })}
        </div>
        <div style={{ padding: '0 16px 16px', fontSize: 11.5, color: 'var(--fg-3)' }}>
          {modulos.length} módulo(s) ativo(s)
        </div>
      </Card>

      <Card padding={0}>
        <CardHeader title="Importar / Exportar configuração" subtitle="Clone setup entre grupos via JSON" />
        <div style={{ padding: 16, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <ExportarBotao />
          <ImportarBotao onImportado={() => window.location.reload()} />
          <div style={{ flex: 1, fontSize: 11.5, color: 'var(--fg-3)' }}>
            Exporta tipos de estoque, categorias e branding (sem logo nem dados de uso).
          </div>
        </div>
      </Card>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <Button
          variant="primary"
          onClick={() =>
            salvar.mutate({
              nome,
              corAccent: corAccent || null,
              slogan: slogan || null,
              logoUrl: logoUrl || null,
              modulosAtivos: modulos,
            })
          }
          disabled={salvar.isPending}
        >
          {salvar.isPending ? 'Salvando…' : 'Salvar alterações'}
        </Button>
        {feedback && <Badge tone="success">{feedback}</Badge>}
      </div>
    </div>
  );
}

function CardHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--bd-1)' }}>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{title}</div>
      <div style={{ fontSize: 11.5, color: 'var(--fg-3)' }}>{subtitle}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 10.5, color: 'var(--fg-3)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 500 }}>
        {label}
      </span>
      {children}
    </label>
  );
}

function Empty({ texto }: { texto: string }) {
  return <div style={{ textAlign: 'center', color: 'var(--fg-3)', fontSize: 12 }}>{texto}</div>;
}

/* ─── Upload de logo ─────────────────────────────────────────────── */

function LogoUploader({ logoUrl, onChange }: { logoUrl: string; onChange: (url: string) => void }) {
  const qc = useQueryClient();
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setErro('Arquivo maior que 2 MB');
      return;
    }
    setErro(null);
    setEnviando(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const resp = await api.post<{ logoUrl: string }>('/admin/grupo/logo', fd, {
        headers: { 'content-type': 'multipart/form-data' },
      });
      onChange(resp.data.logoUrl);
      qc.invalidateQueries({ queryKey: ['grupo'] });
      qc.invalidateQueries({ queryKey: ['admin', 'grupo'] });
    } catch (err) {
      const e = err as { response?: { data?: { error?: string } } };
      setErro(e.response?.data?.error ?? 'Falha no envio');
    }
    setEnviando(false);
    e.target.value = '';
  };

  const remover = async () => {
    setEnviando(true);
    try {
      await api.delete('/admin/grupo/logo');
      onChange('');
      qc.invalidateQueries({ queryKey: ['grupo'] });
      qc.invalidateQueries({ queryKey: ['admin', 'grupo'] });
    } catch {
      setErro('Falha ao remover');
    }
    setEnviando(false);
  };

  const previewSrc = logoUrl ? (logoUrl.startsWith('http') ? logoUrl : `/api${logoUrl}`) : '';

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 4 }}>
      <div
        style={{
          width: 56,
          height: 56,
          borderRadius: 8,
          background: 'var(--bg-2)',
          border: '1px solid var(--bd-1)',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          flexShrink: 0,
        }}
      >
        {previewSrc ? (
          <img
            src={previewSrc}
            alt="Logo"
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
        ) : (
          <Icons.flame size={22} style={{ color: 'var(--fg-3)' }} />
        )}
      </div>
      <div style={{ flex: 1 }}>
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            border: '1px solid var(--bd-2)',
            borderRadius: 6,
            cursor: 'pointer',
            fontSize: 12,
            background: 'var(--bg-1)',
          }}
        >
          <Icons.plus size={11} />
          {enviando ? 'Enviando...' : logoUrl ? 'Trocar logo' : 'Enviar logo'}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={onFile}
            style={{ display: 'none' }}
          />
        </label>
        {logoUrl && (
          <Button variant="ghost" size="sm" onClick={remover} disabled={enviando} style={{ marginLeft: 6 }}>
            Remover
          </Button>
        )}
        <div style={{ fontSize: 11, color: 'var(--fg-3)', marginTop: 4 }}>
          PNG, JPG, WEBP ou SVG · até 2 MB
        </div>
        {erro && (
          <div style={{ fontSize: 11, color: 'var(--danger)', marginTop: 4 }}>{erro}</div>
        )}
      </div>
    </div>
  );
}

/* ─── Export config ──────────────────────────────────────────────── */

function ExportarBotao() {
  const [exportando, setExportando] = useState(false);

  const exportar = async () => {
    setExportando(true);
    try {
      const resp = await api.get<Blob>('/admin/grupo/export', { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([resp.data], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'config-grupo.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExportando(false);
    }
  };

  return (
    <Button onClick={exportar} disabled={exportando} icon={<Icons.download size={12} />}>
      {exportando ? 'Exportando…' : 'Exportar config'}
    </Button>
  );
}

/* ─── Import config ──────────────────────────────────────────────── */

function ImportarBotao({ onImportado }: { onImportado: () => void }) {
  const [importando, setImportando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.json')) {
      setErro('Arquivo deve ser .json');
      return;
    }
    if (!confirm('Importar irá SUBSTITUIR tipos e categorias atuais. Confirma?')) {
      e.target.value = '';
      return;
    }
    setErro(null);
    setImportando(true);
    try {
      const texto = await file.text();
      const json = JSON.parse(texto);
      await api.post('/admin/grupo/import', json);
      onImportado();
    } catch (err) {
      const e = err as { response?: { data?: { error?: string } }; message?: string };
      setErro(e.response?.data?.error ?? e.message ?? 'Falha na importação');
    }
    setImportando(false);
    e.target.value = '';
  };

  return (
    <>
      <label
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          padding: '6px 12px',
          height: 30,
          border: '1px solid var(--bd-2)',
          borderRadius: 6,
          cursor: 'pointer',
          fontSize: 12.5,
          background: 'var(--bg-2)',
          color: 'var(--fg-0)',
          fontWeight: 500,
        }}
      >
        <Icons.plus size={11} />
        {importando ? 'Importando…' : 'Importar config'}
        <input type="file" accept=".json,application/json" onChange={onFile} style={{ display: 'none' }} />
      </label>
      {erro && <span style={{ fontSize: 11, color: 'var(--danger)' }}>{erro}</span>}
    </>
  );
}
