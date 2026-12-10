/**
 * Runtime configuration. The data source is decided here and nowhere else:
 *   - VITE_DATA_MODE=demo   → always use the in-memory demo (services/demo)
 *   - VITE_DATA_MODE=api    → real backend; the user may still choose "Try the demo" on sign-in,
 *                             which sets a per-tab session flag (sessionStorage, cleared on logout)
 */
const env = import.meta.env;

export const API_ORIGIN = String(env.VITE_API_URL || '').replace(/\/$/, '');
export const BUILD_MODE: 'api' | 'demo' = env.VITE_DATA_MODE === 'demo' ? 'demo' : 'api';
export const ALLOW_DEMO = BUILD_MODE === 'demo' || env.VITE_ALLOW_DEMO !== 'false';

const DEMO_FLAG = 'evenly-demo-session';

export function isDemo(): boolean {
  if (BUILD_MODE === 'demo') return true;
  try {
    return sessionStorage.getItem(DEMO_FLAG) === '1';
  } catch {
    return false;
  }
}

export function setDemoSession(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(DEMO_FLAG, '1');
    else sessionStorage.removeItem(DEMO_FLAG);
  } catch {
    /* private mode */
  }
}
