import { ScrollView, View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../../src/theme';
import { Icons, type IconName } from '../../src/icons';
import { TopBar, IconBtn, KPI, Card, GradientCard, Section, ListRow, Bars, Badge } from '../../src/ui';
import { useAuth } from '../../src/auth';
import { useDashboardKpis, useGraficoFinanceiro, useEstoqueResumo, useAlertas, useReceitasKpis, useItensMovimentados, barrasDoSemestre, rotuloDoSemestre } from '../../src/data';
import { fmtMoeda, fmtCompact, variacao } from '../../src/format';
import { sevTone } from '../../src/sev';

export default function Home() {
  const router = useRouter();
  const { usuario, empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;

  const kpisQ = useDashboardKpis(empresaId, 'mes');
  const graficoQ = useGraficoFinanceiro(empresaId);
  const estoqueQ = useEstoqueResumo(empresaId);
  // Só pendentes: o card se chama "Alertas recentes" e é o resumo do que exige
  // ação. Listar os já lidos fazia o dashboard continuar cheio depois de limpar.
  const alertasQ = useAlertas(empresaId, true);
  const receitasKpisQ = useReceitasKpis(empresaId);
  const movQ = useItensMovimentados(empresaId);

  const k = kpisQ.data;
  const h = new Date().getHours();
  const greeting = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' }).replace('.', '');
  const primeiroNome = usuario?.nome.split(' ')[0] ?? '';

  const baixoTotal = (estoqueQ.data ?? []).reduce((s, t) => s + t.baixoEstoque, 0);
  const margem = k && k.receitaHoje > 0 ? ((k.lucroLiquido / k.receitaHoje) * 100).toFixed(1) : '0';
  const aReceber = receitasKpisQ.data?.pendentes ?? 0;
  const movimentados = movQ.data ?? [];

  const barras = barrasDoSemestre(graficoQ.data);

  const atalhos: { label: string; icon: IconName; tone: 'accent' | 'info' | 'danger' | 'violet'; to: string }[] = [
    { label: 'Pedido', icon: 'plus', tone: 'accent', to: '/pedidos' },
    { label: 'Estoque', icon: 'snowflake', tone: 'info', to: '/estoque' },
    { label: 'Despesa', icon: 'dollar', tone: 'danger', to: '/financeiro' },
    { label: 'Clientes', icon: 'users', tone: 'violet', to: '/clientes' },
  ];

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg0 }} contentContainerStyle={{ paddingBottom: 110 }}>
      <TopBar
        title={`${greeting},`}
        subtitle={`${primeiroNome} · ${hoje}`}
        leading={
          <View style={{ width: 38, height: 38, borderRadius: 11, overflow: 'hidden' }}>
            <GradientCard colors={[C.accent, '#DC2626']} style={{ flex: 1, borderRadius: 11, borderWidth: 0, alignItems: 'center', justifyContent: 'center' }}>
              <Icons.flame size={19} color="#fff" strokeWidth={2.2} />
            </GradientCard>
          </View>
        }
        trailing={
          <IconBtn badge={alertasQ.data?.criticosNaoLidos ? String(alertasQ.data.criticosNaoLidos) : undefined} onPress={() => router.push('/alertas')}>
            <Icons.bell size={16} color={C.fg1} />
          </IconBtn>
        }
      />

      <View style={{ paddingHorizontal: 16, gap: 14 }}>
        {/* Hero — receita do mês */}
        <GradientCard colors={[`${C.accent}30`, C.bg1]} locations={[0, 0.55]} style={{ padding: 16, borderColor: `${C.accent}30` }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text style={{ fontSize: 12, color: C.accent, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 }}>Receita do mês</Text>
            {k && variacao(k.receitaHoje, k.receitaAnterior) && (
              <Badge tone={variacao(k.receitaHoje, k.receitaAnterior)!.dir === 'up' ? 'success' : 'danger'} dot>
                {(variacao(k.receitaHoje, k.receitaAnterior)!.dir === 'up' ? '+' : '-') + variacao(k.receitaHoje, k.receitaAnterior)!.value}
              </Badge>
            )}
          </View>
          <Text style={{ fontFamily: 'monospace', fontSize: 34, fontWeight: '700', color: C.fg0, letterSpacing: -0.85, lineHeight: 38 }}>
            {k ? fmtMoeda(k.receitaHoje) : '—'}
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
            <Text style={{ fontSize: 13, color: C.fg2 }}>Lucro: <Text style={{ color: C.fg0, fontWeight: '600' }}>{k ? fmtCompact(k.lucroLiquido) : '—'}</Text></Text>
            <Text style={{ fontSize: 13, color: C.fg2 }}>Margem {margem}%</Text>
          </View>
        </GradientCard>

        {/* KPIs 2x2 */}
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <KPI label="Despesas" value={k ? fmtCompact(k.despesasHoje) : '—'} sub="no mês" trend={k ? variacao(k.despesasHoje, k.despesasAnterior) : undefined} tone="danger" icon={<Icons.trendingDown size={11} color={C.danger} />} />
            <KPI label="Pedidos" value={k ? String(k.pedidosAbertos) : '—'} sub={k ? `${k.pedidosPendentes} pendentes` : ''} tone="info" icon={<Icons.cart size={11} color={C.info} />} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <KPI label="Est. baixo" value={String(baixoTotal)} sub="itens" tone="warning" icon={<Icons.alertTri size={11} color={C.warning} />} />
            <KPI label="A receber" value={fmtCompact(aReceber)} sub="pendente" tone="accent" icon={<Icons.dollar size={11} color={C.accent} />} />
          </View>
        </View>

        {/* Gráfico */}
        <Card style={{ padding: 14 }}>
          <View style={{ marginBottom: 10 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: C.fg0 }}>Receitas vs Despesas</Text>
            <Text style={{ fontSize: 13, color: C.fg3 }}>{rotuloDoSemestre()}</Text>
          </View>
          {barras.length > 0 ? <Bars data={barras} /> : <Text style={{ fontSize: 14, color: C.fg3, paddingVertical: 20, textAlign: 'center' }}>Sem dados no período</Text>}
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 14, marginTop: 8 }}>
            <Legend color={C.success} label="Receitas" />
            <Legend color={C.danger} label="Despesas" />
          </View>
        </Card>

        {/* Atalhos */}
        <Section title="Atalhos">
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {atalhos.map((s) => <Shortcut key={s.label} {...s} onPress={() => router.push(s.to as never)} />)}
          </View>
        </Section>

        {/* Alertas recentes */}
        <Section title="Alertas recentes" action={<Pressable onPress={() => router.push('/alertas')}><Text style={{ color: C.accent, fontSize: 14, fontWeight: '500' }}>Ver todos</Text></Pressable>}>
          <Card style={{ padding: 0 }}>
            {(alertasQ.data?.data ?? []).slice(0, 4).map((a, i, arr) => (
              <ListRow
                key={a.id}
                icon={sevTone(a.severidade) === 'danger' ? <Icons.alertTri size={14} color={C.danger} /> : sevTone(a.severidade) === 'warning' ? <Icons.alert size={14} color={C.warning} /> : <Icons.info size={14} color={C.info} />}
                title={a.titulo}
                desc={a.descricao}
                tone={sevTone(a.severidade)}
                last={i === arr.length - 1}
              />
            ))}
            {(!alertasQ.data || alertasQ.data.data.length === 0) && (
              <Text style={{ fontSize: 14, color: C.fg3, padding: 16, textAlign: 'center' }}>Nenhum alerta ativo 🎉</Text>
            )}
          </Card>
        </Section>

        {/* Mais movimentados */}
        <Section title="Mais movimentados">
          <Card style={{ padding: 0 }}>
            {movimentados.slice(0, 4).map((it, i, arr) => (
              <ListRow
                key={it.itemId}
                icon={<Text style={{ fontFamily: 'monospace', fontSize: 13, fontWeight: '700', color: C.fg2 }}>{i + 1}</Text>}
                title={it.nome}
                desc={`↑ ${it.entradas} · ↓ ${it.saidas}`}
                tone="neutral"
                right={
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontFamily: 'monospace', fontSize: 15, fontWeight: '600', color: C.fg0 }}>{it.totalMovimentacoes}</Text>
                    <Text style={{ fontSize: 12, color: C.fg3 }}>movim.</Text>
                  </View>
                }
                last={i === arr.length - 1}
              />
            ))}
            {movimentados.length === 0 && (
              <Text style={{ fontSize: 14, color: C.fg3, padding: 16, textAlign: 'center' }}>Sem movimentações no período</Text>
            )}
          </Card>
        </Section>
      </View>
    </ScrollView>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: color }} />
      <Text style={{ fontSize: 13, color: C.fg2 }}>{label}</Text>
    </View>
  );
}

function Shortcut({ label, icon, tone, onPress }: { label: string; icon: IconName; tone: 'accent' | 'info' | 'danger' | 'violet'; onPress: () => void }) {
  const Icon = Icons[icon];
  const map = { accent: [C.accentSoft, C.accent], info: [C.infoSoft, C.info], danger: [C.dangerSoft, C.danger], violet: [C.violetSoft, C.violet] } as const;
  const [bg, fg] = map[tone];
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 12, backgroundColor: C.bg1, borderWidth: 1, borderColor: C.bd1, borderRadius: 12 }, pressed && { opacity: 0.7 }]}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={18} color={fg} />
      </View>
      <Text style={{ fontSize: 13, fontWeight: '500', color: C.fg1 }}>{label}</Text>
    </Pressable>
  );
}
