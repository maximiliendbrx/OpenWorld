import { describe, expect, it } from 'vitest';
import { routeSignature, savedWithCurrent } from './autosave';

const base = { name: 'A', activity: 'road' as const, points: [{ id: 'a', lat: 1, lng: 2 }, { id: 'b', lat: 3, lng: 4 }], boundaries: [], cached: null };
describe('routeSignature', () => {
  it('est stable pour un même contenu', () => { expect(routeSignature(base)).toBe(routeSignature({ ...base })); });
  it('change quand un point bouge', () => { expect(routeSignature(base)).not.toBe(routeSignature({ ...base, points: [base.points[0], { id: 'b', lat: 3, lng: 4.1 }] })); });
  it('change avec le nom, l’activité ou les routes rapides', () => {
    expect(routeSignature(base)).not.toBe(routeSignature({ ...base, name: 'B' }));
    expect(routeSignature(base)).not.toBe(routeSignature({ ...base, activity: 'gravel' }));
    expect(routeSignature(base)).not.toBe(routeSignature({ ...base, avoidFastRoads: true }));
  });
  it('change quand le tracé calculé est mis en cache', () => {
    const cached = { key: 'k', activity: 'road' as const, points: base.points, route: { coordinates: [], legs: [], distance: 1 } };
    expect(routeSignature(base)).not.toBe(routeSignature({ ...base, cached }));
    const recalculated = { ...cached, route: { ...cached.route, distance: 2 } };
    expect(routeSignature({ ...base, cached })).not.toBe(routeSignature({ ...base, cached: recalculated }));
  });
});

describe('enregistrer en quittant un parcours', () => {
  const snapshot = { version: 1 as const, ...base };
  const saved = { id: 's1', updatedAt: '1', favorite: true, snapshot: { ...snapshot, savedId: 's1' } };
  const run = (list: typeof saved[], current: object, modified: boolean) => savedWithCurrent(list, { ...snapshot, ...current }, modified, () => 'neuf', '2');
  it('enregistre un parcours jamais enregistré, même sans retouche', () => {
    expect(run([], {}, false)).toMatchObject({ id: 'neuf', isNew: true });
  });
  it('met à jour un parcours modifié en gardant son favori', () => {
    expect(run([saved], { name: 'B', savedId: 's1' }, true)?.list[0]).toMatchObject({ id: 's1', updatedAt: '2', favorite: true });
  });
  it('n’écrit rien pour un parcours inchangé, d’un seul point, ou supprimé et non retouché', () => {
    expect(run([saved], { name: 'ancien', savedId: 's1' }, false)).toBeNull();
    expect(run([saved], { savedId: 's1' }, true)).toBeNull();
    expect(run([], { points: [base.points[0]] }, true)).toBeNull();
    expect(run([], { savedId: 'parti' }, false)).toBeNull();
  });
});
