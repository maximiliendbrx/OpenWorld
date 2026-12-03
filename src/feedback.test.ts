import { expect, it } from 'vitest';
import { betaNoticeSeen, rememberBetaNotice, shouldShowBetaNotice, shouldWelcome } from './feedback';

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
it('accueille un nouveau compte, même s’il a confirmé son adresse le lendemain', () => {
  const base = { createdAt: '2026-12-02T10:00:00Z', savedCount: 0, seen: false, now: Date.parse('2026-12-03T10:00:00Z') };
  expect(shouldWelcome(base)).toBe(true);
  expect(shouldWelcome({ ...base, seen: true })).toBe(false);
  expect(shouldWelcome({ ...base, savedCount: 1 })).toBe(false);
  expect(shouldWelcome({ ...base, createdAt: '2026-11-01T10:00:00Z' })).toBe(false);
  expect(shouldWelcome({ ...base, createdAt: '' })).toBe(false);
});
