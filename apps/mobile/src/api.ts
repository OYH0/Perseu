/**
 * Cliente HTTP do app mobile.
 * - baseURL derivada automaticamente do host do Metro em dev (funciona em
 *   emulador Android e em device físico na mesma rede), ou de EXPO_PUBLIC_API_URL.
 * - tokens persistidos em expo-secure-store, com refresh automático no 401.
 */
import axios, { type AxiosRequestConfig } from 'axios';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';

const API_PORT = 3001;

function resolveBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/$/, '');

  // Ex.: "192.168.0.10:8081" → host do computador que roda o Metro
  const hostUri = Constants.expoConfig?.hostUri ?? '';
  const host = String(hostUri).split(':')[0];
  if (host) return `http://${host}:${API_PORT}`;

  // Fallback (definido em app.json → extra.apiUrl)
  const extra = (Constants.expoConfig?.extra as { apiUrl?: string } | undefined)?.apiUrl;
  return (extra ?? `http://localhost:${API_PORT}`).replace(/\/$/, '');
}

export const API_BASE = resolveBaseUrl();

export const api = axios.create({ baseURL: API_BASE, timeout: 15000 });

/* ---------- Tokens ---------- */
const ACCESS_KEY = 'access_token';
const REFRESH_KEY = 'refresh_token';

let accessToken: string | null = null;
let refreshToken: string | null = null;

export async function loadTokens() {
  accessToken = await SecureStore.getItemAsync(ACCESS_KEY);
  refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  return { accessToken, refreshToken };
}

export async function setTokens(access: string, refresh: string) {
  accessToken = access;
  refreshToken = refresh;
  await SecureStore.setItemAsync(ACCESS_KEY, access);
  await SecureStore.setItemAsync(REFRESH_KEY, refresh);
}

export async function clearTokens() {
  accessToken = null;
  refreshToken = null;
  await SecureStore.deleteItemAsync(ACCESS_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
}

export function getAccessToken() {
  return accessToken;
}

/* ---------- Interceptors ---------- */
api.interceptors.request.use((config) => {
  if (accessToken) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

const AUTH_ROUTES = ['/auth/login', '/auth/refresh', '/auth/logout'];

api.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config as AxiosRequestConfig & { _retry?: boolean };
    const url = original?.url ?? '';
    const isAuthRoute = AUTH_ROUTES.some((r) => url.includes(r));

    if (error.response?.status === 401 && !original._retry && !isAuthRoute && refreshToken) {
      original._retry = true;
      try {
        const { data } = await axios.post(`${API_BASE}/auth/refresh`, { refreshToken });
        if (data?.accessToken) {
          accessToken = data.accessToken;
          await SecureStore.setItemAsync(ACCESS_KEY, data.accessToken);
          original.headers = original.headers ?? {};
          original.headers.Authorization = `Bearer ${data.accessToken}`;
          return api(original);
        }
      } catch {
        await clearTokens();
      }
    }
    return Promise.reject(error);
  },
);
