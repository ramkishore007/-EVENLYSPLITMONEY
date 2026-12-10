/**
 * Axios adapter that routes requests to the in-memory demo server instead of the network.
 * Because it plugs in at the transport layer, every screen and service is identical in
 * demo and production – only where the data comes from changes.
 */
import { AxiosError, AxiosHeaders, type AxiosAdapter, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';
import { DemoError, handleDemo } from './server';

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

function parseBody(data: unknown): { body: Record<string, unknown>; files: File[] } {
  if (data instanceof FormData) {
    const files: File[] = [];
    let body: Record<string, unknown> = {};
    data.forEach((v, k) => {
      if (v instanceof File) files.push(v);
      else if (k === 'data') body = JSON.parse(String(v));
      else body[k] = v;
    });
    return { body, files };
  }
  if (typeof data === 'string' && data) {
    try { return { body: JSON.parse(data), files: [] }; } catch { return { body: {}, files: [] }; }
  }
  return { body: (data as Record<string, unknown>) || {}, files: [] };
}

export const demoAdapter: AxiosAdapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
  await delay(150); // realistic latency so loading states are visible
  const url = new URL(config.url || '', 'http://demo.local/');
  const query: Record<string, string> = {};
  url.searchParams.forEach((v, k) => { query[k] = v; });
  Object.entries((config.params as Record<string, string>) || {}).forEach(([k, v]) => { query[k] = String(v); });
  const auth = config.headers?.Authorization ? String(config.headers.Authorization) : '';
  const { body, files } = parseBody(config.data);
  const base = { config, request: {}, statusText: 'OK' };
  try {
    const res = handleDemo({
      method: (config.method || 'get').toUpperCase(),
      path: url.pathname.replace(/\/$/, '') || '/',
      query,
      body,
      files,
      token: auth.startsWith('Bearer ') ? auth.slice(7) : null,
    });
    // deep-copy JSON so callers can't mutate the in-memory store by accident
    const data = res.data instanceof Blob ? res.data : JSON.parse(JSON.stringify(res.data ?? null));
    return { ...base, data, status: res.status || 200, headers: new AxiosHeaders(res.headers || {}) };
  } catch (e) {
    const err = e instanceof DemoError ? e : new DemoError(500, (e as Error).message, 'DEMO_ERROR');
    const response: AxiosResponse = { ...base, status: err.status, statusText: 'Error', data: { error: { message: err.message, code: err.code } }, headers: new AxiosHeaders() };
    throw new AxiosError(err.message, String(err.status), config, {}, response);
  }
};
