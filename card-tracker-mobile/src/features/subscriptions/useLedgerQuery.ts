import { useCallback, useEffect, useRef, useState } from 'react';

import { useAppSelector } from '../../store/hooks';

export type QueryState<T> =
  | { status: 'loading'; data?: T }
  | { status: 'ready'; data: T }
  | { status: 'error'; data?: T };

/**
 * Loads data from the database, and loads it again whenever the ledger changes (a save, a move,
 * a delete) or `deps` change. The last good data stays while reloading, so lists don't flash.
 */
export function useLedgerQuery<T>(load: () => Promise<T>, deps: readonly unknown[]): QueryState<T> & { reload: () => void } {
  const version = useAppSelector((s) => s.ledger.version);
  const [state, setState] = useState<QueryState<T>>({ status: 'loading' });
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    let active = true;
    loadRef
      .current()
      .then((data) => {
        if (active) setState({ status: 'ready', data });
      })
      .catch(() => {
        if (active) setState((s) => ({ status: 'error', data: s.data }));
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, tick, ...deps]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { ...state, reload };
}
