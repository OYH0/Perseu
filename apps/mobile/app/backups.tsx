/**
 * Backups no celular (ADR-012, adendo 2026-08-29).
 *
 * Gerar e conferir: as duas coisas que o dono do negócio quer poder fazer de
 * qualquer lugar, sobretudo antes de uma operação de risco.
 *
 * RESTAURAR não vem para o celular, e isso é decisão, não esquecimento: a
 * restauração cria uma empresa a partir do arquivo e não tem desfazer. Um toque
 * errado num aparelho, com o polegar, não pode ter esse alcance — fica na web,
 * onde o fluxo tem confirmação e contexto. A tela diz isso ao usuário.
 */
import { ScrollView, View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, Card, Section, ListRow, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { useBackups, useGerarBackup } from '../src/data';

const dataHora = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const tamanho = (b?: number | null) => (b == null ? '—' : b > 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

export default function Backups() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;

  const backupsQ = useBackups(empresaId);
  const gerar = useGerarBackup(empresaId);
  const lista = backupsQ.data ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Backup"
        subtitle={lista.length ? `${lista.length} cópia(s) arquivada(s)` : 'Cópias de segurança'}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 14 }}>
        <Pressable
          onPress={() => { if (!gerar.isPending) gerar.mutate(); }}
          disabled={gerar.isPending}
          style={{ backgroundColor: C.accent, paddingVertical: 13, borderRadius: 11, alignItems: 'center', opacity: gerar.isPending ? 0.6 : 1 }}
        >
          <Text style={{ color: '#fff', fontWeight: '600', fontSize: 15 }}>
            {gerar.isPending ? 'Gerando…' : 'Gerar backup agora'}
          </Text>
        </Pressable>
        {gerar.isError && (
          <View style={{ padding: 10, borderRadius: 8, backgroundColor: C.dangerSoft }}>
            <Text style={{ color: C.danger, fontSize: 14 }}>Não foi possível gerar o backup.</Text>
          </View>
        )}

        <Section title="Cópias arquivadas">
          <Card style={{ padding: 0 }}>
            {backupsQ.isLoading && <Hint text="Carregando…" />}
            {backupsQ.data && lista.length === 0 && <Hint text="Nenhum backup gerado ainda." />}
            {lista.map((b, i, arr) => (
              <ListRow
                key={b.id}
                icon={<Icons.shield size={14} color={C.success} />}
                title={dataHora(b.createdAt)}
                desc={`${b.totalRegistros} registros · ${tamanho(b.tamanhoBytes)}${b.criadoPorNome ? ` · ${b.criadoPorNome}` : ''}`}
                tone="success"
                last={i === arr.length - 1}
              />
            ))}
          </Card>
        </Section>

        <Text style={{ fontSize: 13, color: C.fg3, lineHeight: 19, paddingHorizontal: 2 }}>
          Restaurar um backup cria uma empresa a partir do arquivo e não tem desfazer —
          por isso continua só no CRM web, onde a confirmação tem o contexto todo.
        </Text>
      </ScrollView>
    </View>
  );
}
