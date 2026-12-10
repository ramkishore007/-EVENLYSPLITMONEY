import { useEffect, useState } from 'react';
import { Auth } from '../services/api';
import type { Providers } from '../types/api';

let cache: Promise<Providers> | null = null;

/** Server capabilities (phone sign-in method, Razorpay key, social logins) – fetched once per app session. */
export function useProviders(): Providers | null {
  const [p, setP] = useState<Providers | null>(null);
  useEffect(() => {
    if (!cache) cache = Auth.providers().catch((e) => { cache = null; throw e; });
    let alive = true;
    cache.then((v) => { if (alive) setP(v); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  return p;
}
