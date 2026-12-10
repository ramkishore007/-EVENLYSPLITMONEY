import { useCallback, useEffect, useRef, useState } from 'react';
import { errMsg } from '../services/api';
import { useRealtime } from '../context/RealtimeContext';

/**
 * Load data from the API with loading / error states.
 * Re-runs when `deps` change and when the realtime version changes (live updates).
 */
export function useAsync(fn, deps = [], { live = true } = {}) {
  const rt = useRealtime();
  const version = live && rt ? rt.version : 0;
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const seq = useRef(0);

  const run = useCallback(
    (silent) => {
      const id = ++seq.current;
      if (!silent) setState((s) => ({ ...s, loading: true, error: null }));
      return fn()
        .then((data) => {
          if (id === seq.current) setState({ data, error: null, loading: false });
          return data;
        })
        .catch((e) => {
          if (id === seq.current) setState((s) => ({ data: silent ? s.data : null, error: errMsg(e), loading: false }));
        });
    },
    deps // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => { run(false); }, [run]);
  useEffect(() => { if (version) run(true); }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  return { ...state, reload: () => run(false), refresh: () => run(true), setData: (data) => setState((s) => ({ ...s, data })) };
}
