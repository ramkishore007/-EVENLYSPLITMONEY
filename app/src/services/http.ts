import axios, { type AxiosError } from 'axios';
import { API_ORIGIN, isDemo } from './config';
import { kv, platform } from './platform';
import { demoAdapter } from './demo/adapter';

const TOKEN_KEY = 'evenly-token';
let token: string | null = null;

/** Session token: kept in memory, persisted with Capacitor Preferences (native) / localStorage (web). */
export const session = {
  async load(): Promise<string | null> {
    token = await kv.get(TOKEN_KEY);
    return token;
  },
  get: () => token,
  async set(t: string) {
    token = t;
    await kv.set(TOKEN_KEY, t);
  },
  async clear() {
    token = null;
    await kv.remove(TOKEN_KEY);
  },
};

export const http = axios.create({ baseURL: `${API_ORIGIN}/api`, timeout: 30000 });

http.interceptors.request.use((cfg) => {
  if (token) cfg.headers.Authorization = `Bearer ${token}`;
  cfg.headers['X-Client-Platform'] = platform;
  // Demo mode: the same requests are answered by the in-memory demo server – UI code is identical
  if (isDemo()) cfg.adapter = demoAdapter;
  return cfg;
});

let unauthorizedHandler: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: () => void) => { unauthorizedHandler = fn; };
http.interceptors.response.use(
  (r) => r,
  (err: AxiosError) => {
    if (err.response?.status === 401 && unauthorizedHandler && !String(err.config?.url).startsWith('/auth/otp')) unauthorizedHandler();
    return Promise.reject(err);
  }
);

type ApiErrorBody = { error?: { message?: string; code?: string; details?: unknown } };

export function errMsg(e: unknown, fallback = 'Something went wrong. Please try again.'): string {
  const ax = e as AxiosError<ApiErrorBody>;
  if (ax?.response?.data?.error?.message) return ax.response.data.error.message;
  if (ax?.request && !ax.response) return 'Network error – check your connection and try again.';
  return (e as Error)?.message || fallback;
}
export const errCode = (e: unknown) => (e as AxiosError<ApiErrorBody>)?.response?.data?.error?.code;
export const errDetails = <T = unknown>(e: unknown) => (e as AxiosError<ApiErrorBody>)?.response?.data?.error?.details as T | undefined;

/** Absolute URL for files served by the API (avatars). Demo blobs and http URLs pass through. */
export const assetUrl = (p: string | null | undefined): string | null =>
  !p ? null : /^(https?:|blob:|data:)/.test(p) ? p : `${API_ORIGIN}${p}`;
export const socketOrigin = () => API_ORIGIN || undefined;
