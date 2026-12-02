import { describe, expect, it } from 'vitest';
import { arrowTriangle, arrowsAlong, offsetLine } from './lineGeometry';

const east = [{ x: 0, y: 0 }, { x: 300, y: 0 }];
describe('tracé affiché', () => {
  it('décale à droite du sens de parcours : aller et retour se retrouvent côte à côte', () => {
    expect(offsetLine(east, 3).map(p => p.y)).toEqual([3, 3]);
    expect(offsetLine([...east].reverse(), 3).map(p => p.y)).toEqual([-3, -3]);
  });
  it('raccorde un virage à angle droit', () => {
    expect(offsetLine([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }], 3)[1]).toEqual({ x: 97, y: 3 });
  });
  it('ne part pas au loin sur un demi-tour', () => {
    const moved = offsetLine([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 1 }], 3);
    expect(Math.max(...moved.slice(1, 3).map(p => Math.hypot(p.x - 100, p.y)))).toBeLessThan(3.1);
  });
  it('place des flèches régulières dans le sens du parcours', () => {
    expect(arrowsAlong(east, 100).map(a => [a.x, a.dx])).toEqual([[50, 1], [150, 1], [250, 1]]);
    expect(arrowsAlong([...east].reverse(), 100)[0]).toMatchObject({ x: 250, dx: -1 });
  });
  it('met une flèche au milieu d’une ligne courte, aucune sur une ligne minuscule, et seulement les visibles', () => {
    expect(arrowsAlong([{ x: 0, y: 0 }, { x: 60, y: 0 }], 110).map(a => a.x)).toEqual([30]);
    expect(arrowsAlong([{ x: 0, y: 0 }, { x: 10, y: 0 }], 110)).toEqual([]);
    expect(arrowsAlong(east, 100, p => p.x < 100).length).toBe(1);
  });
  it('dessine une pointe vers l’avant', () => {
    expect(arrowTriangle({ x: 0, y: 0, dx: 1, dy: 0 }, 5)[0]).toEqual({ x: 5, y: 0 });
  });
});
