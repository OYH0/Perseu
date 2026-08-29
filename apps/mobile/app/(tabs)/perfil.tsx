import { ScrollView, View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../../src/theme';
import { Icons } from '../../src/icons';
import { TopBar, Card, Section, ListRow, Badge } from '../../src/ui';
import { useAuth } from '../../src/auth';

const PAPEL_LABEL: Record<string, string> = { master: 'MASTER', admin: 'ADMIN', staff: 'EQUIPE' };

export default function Perfil() {
  const { usuario, empresas, empresaSelecionada, selecionarEmpresa, logout } = useAuth();
  const router = useRouter();
  if (!usuario) return null;

  const iniciais = usuario.nome.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const isMaster = usuario.papel === 'master';
  const ehGestor = isMaster || usuario.papel === 'admin';

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg0 }} contentContainerStyle={{ paddingBottom: 110 }}>
      <TopBar title="Perfil" />

      <View style={{ paddingHorizontal: 16, gap: 14 }}>
        {/* Cabeçalho do usuário */}
        <Card style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 60, height: 60, borderRadius: 60, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 22, fontWeight: '700', color: C.accent }}>{iniciais}</Text>
            {isMaster && (
              <View style={{ position: 'absolute', bottom: -2, right: -2, width: 22, height: 22, borderRadius: 22, backgroundColor: C.warning, borderWidth: 3, borderColor: C.bg1, alignItems: 'center', justifyContent: 'center' }}>
                <Icons.crown size={11} color={C.bg0} strokeWidth={3} />
              </View>
            )}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '600', color: C.fg0 }}>{usuario.nome}</Text>
            <Text numberOfLines={1} style={{ fontSize: 14, color: C.fg3, marginBottom: 6 }}>{usuario.email}</Text>
            <Badge tone={isMaster ? 'warning' : 'info'}>{PAPEL_LABEL[usuario.papel] ?? usuario.papel}</Badge>
          </View>
        </Card>

        {/* Stats */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Stat value={String(empresas.length)} label="Empresas" />
          <Stat value={isMaster ? '∞' : '1'} label="Acesso" />
          <Stat value={empresaSelecionada ? '1' : '0'} label="Ativa" />
        </View>

        {/* Seletor de empresa */}
        {empresas.length > 0 && (
          <Section title="Empresa ativa">
            <Card style={{ padding: 0 }}>
              {empresas.map((e, i, arr) => {
                const ativa = empresaSelecionada?.id === e.id;
                return (
                  <ListRow key={e.id}
                    icon={<Icons.building size={14} color={ativa ? C.accent : C.fg2} />}
                    title={e.nome}
                    desc={e.papel}
                    tone={ativa ? 'accent' : 'neutral'}
                    onPress={() => selecionarEmpresa(e.id)}
                    right={ativa ? <Icons.check size={16} color={C.accent} /> : undefined}
                    last={i === arr.length - 1}
                  />
                );
              })}
            </Card>
          </Section>
        )}

        {/* CRM & Equipe */}
        <Section title="Gestão">
          <Card style={{ padding: 0 }}>
            <ListRow icon={<Icons.users size={14} color={C.info} />} title="Clientes" tone="info" onPress={() => router.push('/clientes')} right={<Icons.chevRight size={14} color={C.fg3} />} />
            <ListRow icon={<Icons.truck size={14} color={C.accent} />} title="Fornecedores" tone="accent" onPress={() => router.push('/fornecedores')} right={<Icons.chevRight size={14} color={C.fg3} />} />
            <ListRow icon={<Icons.briefcase size={14} color={C.violet} />} title="RH / Equipe" tone="violet" onPress={() => router.push('/rh')} right={<Icons.chevRight size={14} color={C.fg3} />} last />
          </Card>
        </Section>

        <Section title="Comercial">
          <Card style={{ padding: 0 }}>
            <ListRow icon={<Icons.star size={14} color={C.info} />} title="Leads" desc="Prospects e primeiro contato" tone="info" onPress={() => router.push('/leads')} right={<Icons.chevRight size={14} color={C.fg3} />} />
            <ListRow icon={<Icons.trending size={14} color={C.accent} />} title="Pipeline" desc="Funil de oportunidades" tone="accent" onPress={() => router.push('/pipeline')} right={<Icons.chevRight size={14} color={C.fg3} />} last />
          </Card>
        </Section>

        {/* Configurações */}
        <Section title="Configurações">
          <Card style={{ padding: 0 }}>
            <ListRow icon={<Icons.user size={14} color={C.fg2} />} title="Perfil" tone="neutral" right={<Icons.chevRight size={14} color={C.fg3} />} />
            <ListRow icon={<Icons.bell size={14} color={C.fg2} />} title="Notificações" tone="neutral" right={<Icons.chevRight size={14} color={C.fg3} />} />
            <ListRow icon={<Icons.shield size={14} color={C.success} />} title="Segurança" desc="2FA disponível" tone="success" right={<Icons.chevRight size={14} color={C.fg3} />} last />
          </Card>
        </Section>

        <Pressable onPress={logout} style={({ pressed }) => [{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, padding: 12 }, pressed && { opacity: 0.6 }]}>
          <Icons.logout size={14} color={C.danger} />
          <Text style={{ color: C.danger, fontSize: 15, fontWeight: '500' }}>Sair</Text>
        </Pressable>

        {/* Telas trazidas para o mobile em 2026-08-29 (ADR-012, adendo). */}
        <Section title="Sistema">
          <Card style={{ padding: 0 }}>
            <ListRow icon={<Icons.settings size={14} color={C.fg2} />} title="Configurações" desc="Conta, senha e dispositivos" tone="neutral" onPress={() => router.push('/configuracoes')} right={<Icons.chevRight size={14} color={C.fg3} />} />
            {ehGestor && <ListRow icon={<Icons.shield size={14} color={C.success} />} title="Backup" desc="Gerar e conferir cópias" tone="success" onPress={() => router.push('/backups')} right={<Icons.chevRight size={14} color={C.fg3} />} />}
            {isMaster && <ListRow icon={<Icons.crown size={14} color={C.warning} />} title="Administração do Grupo" desc="Quem acessa, e com qual papel" tone="warning" onPress={() => router.push('/master')} right={<Icons.chevRight size={14} color={C.fg3} />} />}
            <ListRow icon={<Icons.logout size={14} color={C.danger} />} title="Sair" tone="danger" onPress={() => void logout()} last />
          </Card>
        </Section>
      </View>
    </ScrollView>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <Card style={{ padding: 12, flex: 1, alignItems: 'center' }}>
      <Text style={{ fontFamily: 'monospace', fontSize: 20, fontWeight: '700', color: C.fg0 }}>{value}</Text>
      <Text style={{ fontSize: 12, color: C.fg3, marginTop: 2 }}>{label}</Text>
    </Card>
  );
}
