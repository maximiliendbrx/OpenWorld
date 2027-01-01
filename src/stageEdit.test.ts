import { expect, it } from 'vitest';
import { editBoundary, stageDistances, type StageDraft } from './stageEdit';
import { stageRanges } from './stages';
import { createGpx, routeKey } from './routing';
import { isSnapshot } from './storage';

function example(): StageDraft {
  return {
    points: [0,2,4].map(lng => ({ id: String(lng), lat: 0, lng })),
    boundaries: ['2'],
    route: {
      legs: [[[0,0],[0,1],[0,2]], [[0,2],[0,4]]],
      coordinates: [[0,0],[0,1],[0,2],[0,4]],
      legElevations: [[10,50,20],[20,60]], legDistances: [2000,2000],
      legAscents: [40,40], legMajorRoadMetres: [0,300], distance: 4000,
    },
  };
}

it('déplace la séparation sans supprimer le checkpoint ni changer la route', () => {
  const before = example();
  const after = editBoundary(before, '2', {leg:1,segment:0,fraction:0.5});
  expect(before).toEqual(example());
  expect(stageDistances(after)).toEqual([3000,1000]);
  expect(after.route.distance).toBe(4000);
  expect(after.route.legAscents).toEqual([40,20,20]);
  expect(after.route.elevations).toEqual([10,50,20,40,60]);
  expect(after.route.legs[0]).toBe(before.route.legs[0]);
  expect(after.points[1].id).toBe('2');
  const gpx = createGpx(after.route, 'Tour', stageRanges(after.points,after.boundaries));
  expect(gpx.match(/<trk>/g)).toHaveLength(2);
  expect(gpx.match(/lon="3"/g)).toHaveLength(2);
  const cached = { key:routeKey('road',after.points), activity:'road', points:after.points, route:after.route };
  expect(isSnapshot({version:1,name:'Tour',activity:'road',points:after.points,boundaries:after.boundaries,cached})).toBe(true);
});

it('ajoute une limite sur un sommet existant et répartit les montées selon les altitudes', () => {
  const after = editBoundary(example(), null, {leg:0,segment:0,fraction:1});
  expect(after.route.coordinates).toEqual(example().route.coordinates);
  expect(stageDistances(after)).toEqual([1000,1000,2000]);
  expect(after.route.legAscents).toEqual([40,0,40]);
  const merged = editBoundary(after, '2');
  expect(stageDistances(merged)).toEqual([1000,3000]);
  expect(merged.route).toBe(after.route);
  expect(() => editBoundary(after, '2', {leg:0,segment:0,fraction:0.5})).toThrow('voisines');
});

it('protège les extrémités, les doublons et les étapes non reliées', () => {
  const draft = example();
  expect(() => editBoundary(draft,null,{leg:0,segment:0,fraction:0})).toThrow('portion');
  expect(() => editBoundary(draft,null,{leg:1,segment:0,fraction:0})).toThrow('déjà');
  draft.points[2].startsNewStage = true;
  expect(() => editBoundary(draft,'2')).toThrow('reliées');
});
