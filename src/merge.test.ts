import { describe, expect, it } from 'vitest';
import { draftToKeep, mergeLibrary, mergeSaved, stamps } from './merge';
import type { SavedRoute, Snapshot } from './storage';
import type { Collection } from './library';

const snapshot = (name: string): Snapshot => ({ version: 1, name, activity: 'road', points: [{ id: 'a', lat: 45, lng: 6 }, { id: 'b', lat: 46, lng: 7 }], boundaries: [], cached: null });
const route = (id: string, name: string, updatedAt: string, favorite?: boolean): SavedRoute => ({ id, updatedAt, snapshot: snapshot(name), ...(favorite ? { favorite } : {}) });
const base = [route('a', 'A', '1'), route('b', 'B', '1')];
const names = (list: SavedRoute[]) => list.map(entry => entry.snapshot.name);

describe('réunion de deux versions', () => {
  it('prend la modification du seul côté qui a changé, sans créer de copie', () => {
    expect(names(mergeSaved(stamps(base), [route('a', 'A2', '2'), base[1]], [base[0], route('b', 'B3', '3')]))).toEqual(['B3', 'A2']);
  });
  it('garde les deux versions quand le même parcours a changé des deux côtés, sans les dupliquer ensuite', () => {
    const merged = mergeSaved(stamps(base), [route('a', 'Ici', '2'), base[1]], [route('a', 'Ailleurs', '3'), base[1]]);
    expect(names(merged)).toEqual(['Ailleurs', 'Ici (autre version)', 'B']);
    expect(mergeSaved(stamps(base), [route('a', 'Ici', '2'), base[1]], merged)).toHaveLength(3);
  });
  it('respecte une suppression, sauf si le parcours a été modifié de l’autre côté', () => {
    expect(names(mergeSaved(stamps(base), [base[0]], base))).toEqual(['A']);
    expect(names(mergeSaved(stamps(base), [base[0]], [base[0], route('b', 'B modifié', '2')]))).toEqual(['B modifié', 'A']);
  });
  it('sans état de référence, ne supprime rien', () => {
    expect(names(mergeSaved(undefined, [base[0]], [base[1]]))).toEqual(['A', 'B']);
  });
  it('suit le côté qui a changé le favori', () => {
    const starred = [route('a', 'A', '1', true)];
    expect(mergeSaved(stamps(starred), [base[0]], starred)[0].favorite).toBeUndefined();
    expect(mergeSaved(stamps([base[0]]), [base[0]], starred)[0].favorite).toBe(true);
  });
  it('réunit les listes de points', () => {
    const list = (id: string): Collection => ({ id, name: id, updatedAt: '1', points: [] });
    expect(mergeLibrary(stamps([list('x')]), [list('x'), list('y')], [list('x'), list('z')]).map(c => c.id)).toEqual(['x', 'y', 'z']);
  });
  it('ne conserve à part un brouillon remplacé que s’il n’existe nulle part ailleurs', () => {
    expect(draftToKeep(snapshot('Ici'), snapshot('Ailleurs'), [], '2')?.snapshot.name).toBe('Ailleurs (autre version)');
    expect(draftToKeep(snapshot('Ici'), snapshot('Ailleurs'), [route('s', 'Ailleurs', '1')], '2')).toBeNull();
    expect(draftToKeep(snapshot('Ici'), { ...snapshot('Ailleurs'), savedId: 'a' }, base, '2')).toBeNull();
    expect(draftToKeep(snapshot('Ici'), snapshot('Ici'), [], '2')).toBeNull();
  });
});
