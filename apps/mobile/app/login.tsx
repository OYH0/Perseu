import { useState } from 'react';
import { View, Text, TextInput, Pressable, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../src/auth';
import { C } from '../src/theme';
import { Icons } from '../src/icons';

export default function Login() {
  const { login } = useAuth();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    setErro(null);
    if (!email.trim() || !senha) {
      setErro('Informe e-mail e senha.');
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), senha);
    } catch (e: unknown) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      setErro(status === 401 ? 'E-mail ou senha inválidos.' : 'Não foi possível conectar ao servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: C.bg0 }}
    >
      <View style={{ flex: 1, paddingHorizontal: 24, justifyContent: 'center', paddingTop: insets.top, paddingBottom: insets.bottom }}>
        {/* Logo */}
        <View style={{ alignItems: 'center', marginBottom: 36 }}>
          <LinearGradient
            colors={[C.accent, '#DC2626']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ width: 64, height: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}
          >
            <Icons.flame size={32} color="#fff" strokeWidth={2.2} />
          </LinearGradient>
          <Text style={{ fontSize: 22, fontWeight: '700', color: C.fg0, letterSpacing: -0.4 }}>Camerino</Text>
          <Text style={{ fontSize: 13, color: C.fg3, marginTop: 4 }}>Gestão do seu negócio</Text>
        </View>

        {/* Form */}
        <View style={{ gap: 12 }}>
          <Field label="E-mail">
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="voce@empresa.com"
              placeholderTextColor={C.fg4}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              style={inputStyle}
            />
          </Field>
          <Field label="Senha">
            <TextInput
              value={senha}
              onChangeText={setSenha}
              placeholder="••••••••"
              placeholderTextColor={C.fg4}
              secureTextEntry
              style={inputStyle}
              onSubmitEditing={onSubmit}
              returnKeyType="go"
            />
          </Field>

          {erro && (
            <View style={{ backgroundColor: C.dangerSoft, borderRadius: 8, padding: 10 }}>
              <Text style={{ color: C.danger, fontSize: 12.5 }}>{erro}</Text>
            </View>
          )}

          <Pressable
            onPress={onSubmit}
            disabled={loading}
            style={({ pressed }) => [{
              backgroundColor: C.accent, borderRadius: 12, paddingVertical: 14,
              alignItems: 'center', justifyContent: 'center', marginTop: 4, flexDirection: 'row', gap: 8,
            }, pressed && { opacity: 0.85 }, loading && { opacity: 0.7 }]}
          >
            {loading && <ActivityIndicator color="#fff" size="small" />}
            <Text style={{ color: '#fff', fontSize: 15, fontWeight: '600' }}>{loading ? 'Entrando…' : 'Entrar'}</Text>
          </Pressable>
        </View>

        <Text style={{ textAlign: 'center', color: C.fg4, fontSize: 11, marginTop: 28 }}>
          Acesso restrito · dados protegidos
        </Text>
      </View>
    </KeyboardAvoidingView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 11, color: C.fg3, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</Text>
      {children}
    </View>
  );
}

const inputStyle = {
  backgroundColor: C.bg1,
  borderWidth: 1,
  borderColor: C.bd1,
  borderRadius: 10,
  paddingHorizontal: 14,
  paddingVertical: 12,
  fontSize: 15,
  color: C.fg0,
} as const;
