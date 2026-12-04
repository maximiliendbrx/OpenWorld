import { expect, it } from 'vitest';
import { fileName } from './download';
import { cardFigures, estimatedSeconds, formatDuration } from './shareCard';

it('estime un temps plus long quand ça grimpe et en VTT', () => {
  expect(estimatedSeconds(54_000, 0, 'road')).toBe(7200);
  expect(estimatedSeconds(54_000, 600, 'road')).toBe(9000);
  expect(estimatedSeconds(54_000, null, 'mtb')).toBeGreaterThan(estimatedSeconds(54_000, null, 'gravel'));
});
it('écrit les durées comme sur un visuel', () => {
  expect(formatDuration(9540)).toBe('2 h 39 min');
  expect(formatDuration(3 * 3600 + 5 * 60)).toBe('3 h 05 min');
  expect(formatDuration(7200)).toBe('2 h');
  expect(formatDuration(2700)).toBe('45 min');
});
it('n’inscrit que les chiffres connus et distingue un temps estimé', () => {
  expect(cardFigures({ distance: 78_440, up: 527, time: '2 h 39 min', estimated: false })).toEqual([{ label: 'Distance', value: '78,44 km' }, { label: 'D+', value: '527 m' }, { label: 'Temps', value: '2 h 39 min' }]);
  expect(cardFigures({ distance: 1000, up: null, time: ' ', estimated: false })).toEqual([{ label: 'Distance', value: '1 km' }]);
  expect(cardFigures({ distance: 1000, up: null, time: '3 min', estimated: true })[1].label).toBe('Temps estimé');
});
it('nomme l’image d’une étape', () => {
  expect(fileName('Tour de Lille', 1, 'png', '-visuel')).toBe('Tour-de-Lille-etape-2-visuel.png');
});
