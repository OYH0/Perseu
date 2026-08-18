import { View, Text, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { C, type Tone } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Badge, Hint, Section } from '../src/ui';
import { useAuth } from '../src/auth';
import { useOportunidades, type Oportunidade } from '../src/data';
import { fmtCompact, fmtMoeda, fmtDiaMes } from '../src/format';

/** Kanban não cabe no celular: viram seções verticais, na ordem do funil. */
const ETAPAS: { id: string; label: string; tone: Tone }[] = [
  { id: 'novo', label: 'Novo', tone: 'info' },
  { id: 'contato', label: 'Contato', tone: 'warning' },
  { id: 'proposta', label: 'Proposta', tone: 'accent' },
  { id: 'negociacao', label: 'Negociação', tone: 'violet' },
  { id: 'fechado_ganho', label: 'Ganho', tone: 'success' },
  { id: 'fechado_perdido', label: 'Perdido', tone: 'neutral' },
];

export default function Pipeline() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();

  const q = useOportunidades(empresaSelecionada?.id);
  const todas = q.data ?? [];

  const abertas = todas.filter((o) => !o.etapa.startsWith('fechado'));
  const valorAberto = abertas.reduce((s, o) => s + Number(o.valorEstimado ?? 0), 0);
  const ganhas = todas.filter((o) => o.etapa === 'fechado_ganho');
  const valorGanho = ganhas.reduce((s, o) => s + Number(o.valorEstimado ?? 0), 0);

  const porEtapa = (id: string) => todas.filter((o) => o.etapa === id);

  const linha = (o: Oportunidade) => (
    <Card key={o.id} style={{ padding: 11 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: 12.5, fontWeight: '600', color: C.fg0 }}>
            {o.titulo}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 11, color: C.fg3, marginTop: 2 }}>
            {o.cliente?.nome ?? o.lead?.nome ?? 'sem contato vinculado'}
            {o.dataFechamentoPrevista ? ' · prev. ' + fmtDiaMes(o.dataFechamentoPrevista) : ''}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontFamily: 'monospace', fontSize: 13, fontWeight: '700', color: C.fg0 }}>
            {fmtMoeda(Number(o.valorEstimado ?? 0))}
          </Text>
          <Text style={{ fontSize: 10, color: C.fg4, marginTop: 1 }}>{o.probabilidade}%</Text>
        </View>
      </View>
    </Card>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Pipeline"
        subtitle={abertas.length + ' oportunidade(s) aberta(s)'}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        padBottom={8}
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 12 }} showsVerticalScrollIndicator={false}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <KPI label="Em aberto" value={fmtCompact(valorAberto)} sub={abertas.length + ' negócios'} tone="accent" icon={<Icons.trending size={11} color={C.accent} />} />
          <KPI label="Ganho" value={fmtCompact(valorGanho)} sub={ganhas.length + ' fechados'} tone="success" icon={<Icons.check size={11} color={C.success} />} />
        </View>

        {q.isLoading && <Hint text="Carregando funil…" />}
        {!q.isLoading && todas.length === 0 && <Hint text="Nenhuma oportunidade cadastrada." />}

        {ETAPAS.map((e) => {
          const itens = porEtapa(e.id);
          if (itens.length === 0) return null;
          const total = itens.reduce((s, o) => s + Number(o.valorEstimado ?? 0), 0);
          return (
            <Section
              key={e.id}
              title={e.label}
              action={
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  <Badge tone={e.tone}>{itens.length}</Badge>
                  <Text style={{ fontSize: 11.5, color: C.fg3 }}>{fmtCompact(total)}</Text>
                </View>
              }
            >
              <View style={{ gap: 6 }}>{itens.map(linha)}</View>
            </Section>
          );
        })}
      </ScrollView>
    </View>
  );
}
