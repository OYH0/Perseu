import { useState } from 'react';
import { View, Text, FlatList, Linking, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { C, type Tone } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Chips, Badge, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { useLeads } from '../src/data';
import { fmtDiaMes } from '../src/format';

const FILTROS = ['Todos', 'Novo', 'Contato', 'Qualificado', 'Convertido'];
const paraStatus: Record<string, string | undefined> = {
  Todos: undefined,
  Novo: 'novo',
  Contato: 'contato',
  Qualificado: 'qualificado',
  Convertido: 'convertido',
};
const statusTone: Record<string, Tone> = {
  novo: 'info',
  contato: 'warning',
  qualificado: 'accent',
  convertido: 'success',
  perdido: 'neutral',
};

export default function Leads() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const [filtro, setFiltro] = useState('Todos');

  const q = useLeads(empresaSelecionada?.id, paraStatus[filtro]);
  const leads = q.data ?? [];

  const novos = leads.filter((l) => l.status === 'novo').length;
  const convertidos = leads.filter((l) => l.status === 'convertido').length;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Leads"
        subtitle={leads.length + ' lead(s)'}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        padBottom={8}
      />

      <FlatList
        data={leads}
        keyExtractor={(l) => l.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
        ListHeaderComponent={
          <View style={{ gap: 10, paddingBottom: 4 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI label="Novos" value={String(novos)} sub="aguardando contato" tone="info" icon={<Icons.star size={11} color={C.info} />} />
              <KPI label="Convertidos" value={String(convertidos)} sub="viraram cliente" tone="success" icon={<Icons.check size={11} color={C.success} />} />
            </View>
            <Chips options={FILTROS} value={filtro} onChange={setFiltro} />
          </View>
        }
        renderItem={({ item: l }) => (
          <Card style={{ padding: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '600', color: C.fg0, marginBottom: 4 }}>
                  {l.nome}
                </Text>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Badge tone={statusTone[l.status] ?? 'neutral'}>{l.status}</Badge>
                  <Badge tone="neutral">{l.origem}</Badge>
                  <Text style={{ fontSize: 11, color: C.fg3 }}>{fmtDiaMes(l.createdAt)}</Text>
                </View>
              </View>
            </View>

            {(l.telefone || l.email) && (
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                {l.telefone && (
                  <Pressable
                    onPress={() => Linking.openURL('tel:' + l.telefone)}
                    style={{ flex: 1, backgroundColor: C.bg2, borderRadius: 8, paddingVertical: 9, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6 }}
                  >
                    <Icons.send size={13} color={C.success} />
                    <Text style={{ color: C.success, fontSize: 12, fontWeight: '600' }}>Ligar</Text>
                  </Pressable>
                )}
                {l.email && (
                  <Pressable
                    onPress={() => Linking.openURL('mailto:' + l.email)}
                    style={{ flex: 1, backgroundColor: C.bg2, borderRadius: 8, paddingVertical: 9, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6 }}
                  >
                    <Icons.send size={13} color={C.info} />
                    <Text style={{ color: C.info, fontSize: 12, fontWeight: '600' }}>E-mail</Text>
                  </Pressable>
                )}
              </View>
            )}
          </Card>
        )}
        ListEmptyComponent={q.isLoading ? <Hint text="Carregando…" /> : <Hint text="Nenhum lead com esse filtro." />}
      />
    </View>
  );
}
