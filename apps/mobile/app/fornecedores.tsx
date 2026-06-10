import { useState } from 'react';
import { View, Text, FlatList } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, Card, Badge, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { useFornecedores } from '../src/data';
import { FornecedorSheet } from '../src/sheets';
import { fmtCompact } from '../src/format';

export default function Fornecedores() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;
  const q = useFornecedores(empresaId);
  const itens = q.data?.data ?? [];
  const [addOpen, setAddOpen] = useState(false);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Fornecedores"
        subtitle={`${q.data?.total ?? 0} cadastrados`}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        trailing={<IconBtn active onPress={() => setAddOpen(true)}><Icons.plus size={16} color={C.accent} /></IconBtn>}
      />
      <FornecedorSheet open={addOpen} onClose={() => setAddOpen(false)} empresaId={empresaId} />
      <FlatList
        data={itens}
        keyExtractor={(f) => f.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
        renderItem={({ item: f }) => (
          <Card style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Icons.truck size={18} color={C.accent} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: C.fg0 }}>{f.nome}</Text>
              <Text numberOfLines={1} style={{ fontSize: 11.5, color: C.fg3, marginTop: 1 }}>{f.cidade ?? f.telefone ?? f.email ?? f.cnpj ?? '—'}</Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Badge tone="accent">{f.categoria}</Badge>
              {f.volume30d > 0 && <Text style={{ fontFamily: 'monospace', fontSize: 11, color: C.fg3 }}>{fmtCompact(f.volume30d)}/30d</Text>}
            </View>
          </Card>
        )}
        ListEmptyComponent={q.isLoading ? <Hint text="Carregando…" /> : <Hint text="Nenhum fornecedor cadastrado." />}
      />
    </View>
  );
}
