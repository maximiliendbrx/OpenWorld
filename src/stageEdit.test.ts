import { expect, it } from 'vitest';
import { editBoundary, stageDistances, type StageDraft } from './stageEdit';
import { stageRanges } from './stages';
import { createGpx, routeKey } from './routing';
import { isSnapshot } from './storage';

function example(): StageDraft {
  const points = [0,1,2,3,4].map(lng => ({ id: String(lng), lat: 0, lng }));
  return {
    points, boundaries: ['2'],
    route: {
      legs: [[[0,0],[0,1]], [[0,1],[0.2,1.5],[0,2]], [[0,2],[0,3]], [[0,3],[0,4]]],
      coordinates: [[0,0],[0,1],[0.2,1.5],[0,2],[0,3],[0,4]],
      legElevations: [[10,50],[50,35,20],[20,40],[40,60]],
      legDistances: [1000,1000,1000,1000], legAscents: [40,0,20,20],
      legMajorRoadMetres: [0,0,150,150], distance: 4000,
    },
  };
}

it('déplace une limite sans modifier un seul point ni réécrire la géométrie', () => {
  const before = example();
  const after = editBoundary(before, '2', '3');
  expect(before).toEqual(example());
  expect(stageDistances(after)).toEqual([3000,1000]);
  expect(after.route).toBe(before.route);
  expect(after.points).toBe(before.points);
  const gpx = createGpx(after.route, 'Tour', stageRanges(after.points,after.boundaries));
  expect(gpx.match(/<trk>/g)).toHaveLength(2);
  expect(gpx.match(/lon="3"/g)).toHaveLength(2);
  const cached = { key:routeKey('road',after.points), activity:'road', points:after.points, route:after.route };
  expect(isSnapshot({version:1,name:'Tour',activity:'road',points:after.points,boundaries:after.boundaries,cached})).toBe(true);
});

it('conserve la trace exacte après ajout et fusion', () => {
  const original = example();
  const after = editBoundary(original, null, '1');
  expect(stageDistances(after)).toEqual([1000,1000,2000]);
  const merged = editBoundary(after, '2');
  expect(stageDistances(merged)).toEqual([1000,3000]);
  expect(merged.route).toBe(original.route);
  expect(merged.points).toBe(original.points);
  expect(() => editBoundary(after, '1', '3')).toThrow('voisines');
});

it('refuse les points absents, extrémités, doublons et étapes non reliées', () => {
  const draft = example();
  expect(() => editBoundary(draft,null,'autre')).toThrow('absent');
  expect(() => editBoundary(draft,null,'0')).toThrow('portion');
  expect(() => editBoundary(draft,null,'2')).toThrow('déjà');
  draft.points[3].startsNewStage = true;
  expect(() => editBoundary(draft,'2')).toThrow('reliées');
});
