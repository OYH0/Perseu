import { useState } from 'react';
import { View, Text, FlatList } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, Card, Badge, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { useClientes } from '../src/data';
import { ClienteSheet } from '../src/sheets';
import { fmtMoeda } from '../src/format';

export default function Clientes() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;
  const q = useClientes(empresaId);
  const itens = q.data?.data ?? [];
  const [addOpen, setAddOpen] = useState(false);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Clientes"
        subtitle={`${q.data?.total ?? 0} cadastrados`}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        trailing={<IconBtn active onPress={() => setAddOpen(true)}><Icons.plus size={16} color={C.accent} /></IconBtn>}
      />
      <ClienteSheet open={addOpen} onClose={() => setAddOpen(false)} empresaId={empresaId} />
      <FlatList
        data={itens}
        keyExtractor={(c) => c.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
        renderItem={({ item: c }) => {
          const ini = c.nome.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
          return (
            <Card style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 40, height: 40, borderRadius: 40, backgroundColor: C.infoSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.info, fontWeight: '700', fontSize: 14 }}>{ini}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: C.fg0 }}>{c.nome}</Text>
                <Text numberOfLines={1} style={{ fontSize: 11.5, color: C.fg3, marginTop: 1 }}>{c.telefone ?? c.email ?? c.cpfCnpj ?? '—'}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Badge tone={c.segmento === 'PJ' ? 'violet' : 'info'}>{c.segmento}</Badge>
                {c.totalCompras > 0 && <Text style={{ fontFamily: 'monospace', fontSize: 11.5, color: C.fg2 }}>{fmtMoeda(c.totalCompras)}</Text>}
              </View>
            </Card>
          );
        }}
        ListEmptyComponent={q.isLoading ? <Hint text="Carregando…" /> : <Hint text="Nenhum cliente cadastrado." />}
      />
    </View>
  );
}
