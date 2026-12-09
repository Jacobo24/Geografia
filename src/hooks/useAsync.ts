import { useEffect, useState, type DependencyList } from 'react';

export interface AsyncResult<T> {
  data?: T;
  error?: string;
  loading: boolean;
}

/** Ejecuta una función asíncrona cuando cambian las dependencias. */
export function useAsync<T>(fn: () => Promise<T>, deps: DependencyList): AsyncResult<T> {
  const [state, setState] = useState<AsyncResult<T>>({ loading: true });
  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ data: s.data, loading: true }));
    fn().then(
      (data) => {
        if (!cancelled) setState({ data, loading: false });
      },
      (err: unknown) => {
        if (!cancelled) setState({ error: err instanceof Error ? err.message : String(err), loading: false });
      },
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}
