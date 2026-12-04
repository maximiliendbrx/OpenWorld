import { expect, it } from 'vitest';
import { fileName } from './download';
import { cardFigures, estimatedSeconds, formatDuration, parseSpeed } from './shareCard';

it('calcule le temps à la moyenne visée', () => {
  expect(estimatedSeconds(54_000, 27)).toBe(7200);
  expect(estimatedSeconds(78_440, 29.6)).toBe(9540);
});
it('accepte une moyenne écrite à la française et refuse l’invraisemblable', () => {
  expect(parseSpeed('28')).toBe(28);
  expect(parseSpeed(' 27,5 ')).toBe(27.5);
  for (const text of ['', 'vite', '3', '75', '2e1']) expect(parseSpeed(text)).toBeNull();
});
it('écrit les durées comme sur un visuel', () => {
  expect(formatDuration(9540)).toBe('2 h 39 min');
  expect(formatDuration(3 * 3600 + 5 * 60)).toBe('3 h 05 min');
  expect(formatDuration(7200)).toBe('2 h');
  expect(formatDuration(2700)).toBe('45 min');
});
it('n’affiche le temps que si on l’active, avec la moyenne visée', () => {
  expect(cardFigures({ distance: 78_440, up: 527, speed: null })).toEqual([{ label: 'Distance', value: '78,44 km' }, { label: 'D+', value: '527 m' }]);
  expect(cardFigures({ distance: 81_000, up: null, speed: 27 })).toEqual([{ label: 'Distance', value: '81 km' }, { label: 'Temps à 27 km/h', value: '3 h' }]);
  expect(cardFigures({ distance: 55_000, up: 10, speed: 27.5 })[2]).toEqual({ label: 'Temps à 27,5 km/h', value: '2 h' });
});
it('nomme l’image d’une étape', () => {
  expect(fileName('Tour de Lille', 1, 'png', '-visuel')).toBe('Tour-de-Lille-etape-2-visuel.png');
});
