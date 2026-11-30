import { expect, it } from 'vitest';
import { betaNoticeSeen, rememberBetaNotice, shouldShowBetaNotice } from './feedback';

it('n’affiche l’annonce qu’au premier tracé d’un nouvel utilisateur', () => {
  const base = { editing: true, points: 1, savedCount: 0, seen: false };
  expect(shouldShowBetaNotice(base)).toBe(true);
  expect(shouldShowBetaNotice({ ...base, savedCount: 2 })).toBe(false);
  expect(shouldShowBetaNotice({ ...base, seen: true })).toBe(false);
  expect(shouldShowBetaNotice({ ...base, points: 0 })).toBe(false);
  expect(shouldShowBetaNotice({ ...base, editing: false })).toBe(false);
});
it('mémorise que l’annonce a été vue', () => {
  const data = new Map<string, string>();
  const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } } as unknown as Storage;
  expect(betaNoticeSeen(storage)).toBe(false);
  rememberBetaNotice(storage);
  expect(betaNoticeSeen(storage)).toBe(true);
});
