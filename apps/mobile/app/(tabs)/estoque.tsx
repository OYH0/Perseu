import { useState } from 'react';
import { ScrollView, View, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../../src/theme';
import { Icons, type IconName } from '../../src/icons';
import { TopBar, IconBtn, KPI, Card, Section, ListRow, Donut, Badge } from '../../src/ui';
import { useAuth } from '../../src/auth';
import { useEstoqueResumo, useEstoqueKpis, useItensMaisMovimentados, useAjustesPendentes } from '../../src/data';
import { ItemSheet } from '../../src/sheets';
import { QrSheet } from '../../src/QrSheet';
import { fmtCompact } from '../../src/format';

const TONES = ['info', 'warning', 'accent', 'violet', 'neutral', 'success'] as const;

export default function Estoque() {
  const router = useRouter();
  const { empresaSelecionada, usuario } = useAuth();
  const empresaId = empresaSelecionada?.id;
  const [addOpen, setAddOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  const resumoQ = useEstoqueResumo(empresaId);
  const kpisQ = useEstoqueKpis(empresaId);
  const movimentadosQ = useItensMaisMovimentados(empresaId);
  const podeAprovar = usuario?.papel === 'admin' || usuario?.papel === 'master';
  const pendentesQ = useAjustesPendentes(podeAprovar ? empresaId : undefined);
  const pendentes = pendentesQ.data?.length ?? 0;

  const resumo = resumoQ.data ?? [];
  const totalItens = resumo.reduce((s, t) => s + t.total, 0);
  const baixoTotal = resumo.reduce((s, t) => s + t.baixoEstoque, 0);
  const k = kpisQ.data;

  return (
    <>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg0 }} contentContainerStyle={{ paddingBottom: 110 }}>
      <TopBar title="Estoque" subtitle="Inventário consolidado"
        trailing={
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {podeAprovar && (
              <View>
                <IconBtn onPress={() => router.push('/aprovacoes')}><Icons.check size={16} color={pendentes > 0 ? C.warning : C.fg1} /></IconBtn>
                {pendentes > 0 && (
                  <View style={{ position: 'absolute', top: -3, right: -3, minWidth: 16, height: 16, paddingHorizontal: 3, borderRadius: 8, backgroundColor: C.danger, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>{pendentes}</Text>
                  </View>
                )}
              </View>
            )}
            <IconBtn onPress={() => setQrOpen(true)}><Icons.qr size={16} color={C.fg1} /></IconBtn>
            <IconBtn active onPress={() => setAddOpen(true)}><Icons.plus size={16} color={C.accent} /></IconBtn>
          </View>
        } />

      <View style={{ paddingHorizontal: 16, gap: 14 }}>
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <KPI label="Total itens" value={String(k?.totalItens ?? totalItens)} sub={`${resumo.length} estoques`} tone="info" icon={<Icons.box size={11} color={C.info} />} />
            <KPI label="Baixo estoque" value={String(k?.baixoEstoque ?? baixoTotal)} sub="atenção" tone="danger" icon={<Icons.alertTri size={11} color={C.danger} />} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <KPI label="Movim. 7d" value={String(k?.movimentacoes7d ?? '—')} sub="fluxo" tone="accent" icon={<Icons.refresh size={11} color={C.accent} />} />
            <KPI label="Valor inv." value={k?.valorInventariado != null ? fmtCompact(k.valorInventariado) : '—'} sub="estimado" tone="success" icon={<Icons.dollar size={11} color={C.success} />} />
          </View>
        </View>

        {/* Compras: conferir e aprovar NF-e em campo (a importacao do XML fica na web). */}
        <Section title="Entradas">
          <Card style={{ padding: 0 }}>
            <ListRow
              icon={<Icons.receipt size={14} color={C.accent} />}
              title="Compras / NF-e"
              desc="Conferir e aprovar documentos"
              tone="accent"
              onPress={() => router.push('/compras')}
              right={<Icons.chevRight size={14} color={C.fg3} />}
              last
            />
          </Card>
        </Section>

        <Section title="Estoques">
          <Card style={{ padding: 0 }}>
            {resumo.map((s, i, arr) => {
              const Icon = (Icons[(s.icone as IconName)] ?? Icons.package);
              const tone = TONES[i % TONES.length]!;
              return (
                <ListRow key={s.tipo}
                  icon={<Icon size={16} color={C[(tone === 'neutral' ? 'fg2' : tone) as 'info']} />}
                  title={s.label}
                  desc={`${s.total} itens · ${s.baixoEstoque} em baixa`}
                  tone={tone}
                  onPress={() => router.push(`/estoque/${s.tipo}` as never)}
                  right={
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      {s.baixoEstoque > 0 && <Badge tone="danger" dot>{String(s.baixoEstoque)}</Badge>}
                      <Icons.chevRight size={14} color={C.fg3} />
                    </View>
                  }
                  last={i === arr.length - 1}
                />
              );
            })}
            {resumo.length === 0 && <Text style={{ fontSize: 14, color: C.fg3, padding: 16, textAlign: 'center' }}>Nenhum tipo de estoque configurado.</Text>}
          </Card>
        </Section>

        {(movimentadosQ.data?.length ?? 0) > 0 && (
          <Card style={{ padding: 14 }}>
            <View style={{ marginBottom: 10 }}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: C.fg0 }}>Itens mais movimentados</Text>
              <Text style={{ fontSize: 13, color: C.fg3 }}>Últimos 7 dias</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <Donut data={movimentadosQ.data!} size={118} thickness={17} />
              <View style={{ flex: 1, gap: 6 }}>
                {movimentadosQ.data!.slice(0, 5).map((c) => (
                  <View key={c.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={{ width: 6, height: 6, borderRadius: 6, backgroundColor: c.color }} />
                    <Text numberOfLines={1} style={{ flex: 1, color: C.fg1, fontSize: 13 }}>{c.name}</Text>
                    <Text style={{ fontFamily: 'monospace', color: C.fg2, fontWeight: '500', fontSize: 13 }}>{c.pct}%</Text>
                  </View>
                ))}
              </View>
            </View>
          </Card>
        )}
      </View>
    </ScrollView>
    <QrSheet open={qrOpen} onClose={() => setQrOpen(false)} />
    <ItemSheet open={addOpen} onClose={() => setAddOpen(false)} empresaId={empresaId} />
    </>
  );
}
