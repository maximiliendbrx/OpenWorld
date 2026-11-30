import { describe, expect, it } from 'vitest';
import { FREE_SAVED_LIMIT, SUBSCRIPTIONS_ENABLED, canSaveMore } from './plan';

describe('limites du plan gratuit', () => {
  it('autorise jusqu’à la limite puis bloque les nouveaux parcours', () => {
    expect(canSaveMore('free', FREE_SAVED_LIMIT - 1, true, true)).toBe(true);
    expect(canSaveMore('free', FREE_SAVED_LIMIT, true, true)).toBe(false);
  });
  it('autorise toujours la mise à jour d’un parcours existant', () => {
    expect(canSaveMore('free', FREE_SAVED_LIMIT, false, true)).toBe(true);
  });
  it('ne limite pas le plan Pro', () => {
    expect(canSaveMore('pro', 500, true, true)).toBe(true);
  });
});

describe('service gratuit (abonnements désactivés)', () => {
  it('ne limite aucun enregistrement', () => {
    expect(SUBSCRIPTIONS_ENABLED).toBe(false);
    expect(canSaveMore('free', 500, true)).toBe(true);
  });
});
