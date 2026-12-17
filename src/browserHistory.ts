import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';

/** État de navigation local à l'onglet : les flèches du navigateur le restaurent sans recharger l'application. */
export function useBrowserState<T>(key: string, initial: T): [T, (next: SetStateAction<T>) => void, (next: SetStateAction<T>) => void] {
  const initialRef = useRef(initial);
  const read = useCallback((): T => {
    const state = window.history.state as { horizonsNavigation?: Record<string, unknown> } | null;
    return state?.horizonsNavigation && Object.hasOwn(state.horizonsNavigation, key) ? state.horizonsNavigation[key] as T : initialRef.current;
  }, [key]);
  const [value, setValue] = useState<T>(read);
  const valueRef = useRef(value);
  valueRef.current = value;
  useEffect(() => {
    const restore = () => { const next = read(); valueRef.current = next; setValue(next); };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [read]);
  const updateHistory = useCallback((update: SetStateAction<T>, replace: boolean) => {
    const next = typeof update === 'function' ? (update as (previous: T) => T)(valueRef.current) : update;
    if (JSON.stringify(valueRef.current) === JSON.stringify(next)) return;
    const old = window.history.state;
    const state = old && typeof old === 'object' ? old : {};
    const nextState = { ...state, horizonsNavigation: { ...state.horizonsNavigation, [key]: next } };
    if (replace) window.history.replaceState(nextState, ''); else window.history.pushState(nextState, '');
    valueRef.current = next; setValue(next);
  }, [key]);
  const navigate = useCallback((update: SetStateAction<T>) => updateHistory(update, false), [updateHistory]);
  const replace = useCallback((update: SetStateAction<T>) => updateHistory(update, true), [updateHistory]);
  return [value, navigate, replace];
}

/** Oublie les sous-écrans d’une fenêtre avant une nouvelle ouverture explicite. */
export function clearBrowserStatePrefix(prefix: string): void {
  const state = window.history.state;
  if (!state || typeof state !== 'object' || !state.horizonsNavigation) return;
  const navigation = { ...state.horizonsNavigation };
  for (const key of Object.keys(navigation)) if (key.startsWith(prefix)) delete navigation[key];
  window.history.replaceState({ ...state, horizonsNavigation: navigation }, '');
}
