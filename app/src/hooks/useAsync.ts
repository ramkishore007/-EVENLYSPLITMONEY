import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import { errMsg } from '../services/http';
import { useRealtime } from '../context/RealtimeContext';

export interface AsyncState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
  refresh: () => void;
  setData: (d: T) => void;
}

/** Load data with loading / error states; refetches when deps change and on live updates. */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList = [], { live = true } = {}): AsyncState<T> {
  const { version } = useRealtime();
  const v = live ? version : 0;
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: true });
  const seq = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback((silent: boolean) => {
    const id = ++seq.current;
    if (!silent) setState((s) => ({ ...s, loading: true, error: null }));
    fn()
      .then((data) => { if (id === seq.current) setState({ data, error: null, loading: false }); })
      .catch((e) => { if (id === seq.current) setState((s) => ({ data: silent ? s.data : null, error: errMsg(e), loading: false })); });
  }, deps);

  useEffect(() => { run(false); }, [run]);
  useEffect(() => { if (v) run(true); }, [v]); // eslint-disable-line react-hooks/exhaustive-deps

  return { ...state, reload: () => run(false), refresh: () => run(true), setData: (data: T) => setState((s) => ({ ...s, data })) };
}
