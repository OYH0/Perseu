import { useEffect } from 'react';
import { View } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from '../src/auth';
import { ToastProvider } from '../src/Toasts';
import { useAvisosCriticos } from '../src/useAvisosCriticos';
import { C } from '../src/theme';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false } },
});

/** Sem render próprio: só põe o vigia dentro do ToastProvider. */
function AvisosCriticos() {
  const { empresaSelecionada } = useAuth();
  useAvisosCriticos(empresaSelecionada?.id);
  return null;
}

function Gate() {
  const { status } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (status === 'loading') return;
    const inLogin = segments[0] === 'login';
    if (status === 'guest' && !inLogin) router.replace('/login');
    else if (status === 'authed' && inLogin) router.replace('/');
  }, [status, segments, router]);

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: C.bg0 },
        animation: 'fade',
      }}
    />
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style="light" />
          <ToastProvider>
            <AvisosCriticos />
            <View style={{ flex: 1, backgroundColor: C.bg0 }}>
              <Gate />
            </View>
          </ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
