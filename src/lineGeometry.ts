/** Géométrie d'affichage du tracé, en pixels écran (y vers le bas). */
export type Pixel = { x: number; y: number };
export type Arrow = Pixel & { dx: number; dy: number };

/** Décale une ligne vers la droite de son sens de parcours : un aller et un retour sur la même route se retrouvent côte à côte. */
export function offsetLine(points: Pixel[], distance: number): Pixel[] {
  const line = points.filter((p, i) => !i || p.x !== points[i - 1].x || p.y !== points[i - 1].y);
  if (!distance || line.length < 2) return line;
  const normals = line.slice(1).map((p, i) => {
    const dx = p.x - line[i].x, dy = p.y - line[i].y, length = Math.hypot(dx, dy);
    return { x: -dy / length, y: dx / length };
  });
  const moved: Pixel[] = [];
  line.forEach((p, i) => {
    const before = normals[i - 1] ?? normals[i], after = normals[i] ?? normals[i - 1];
    const cos = before.x * after.x + before.y * after.y;
    // Dans un virage très serré, l'onglet partirait loin : on raccorde les deux côtés tels quels.
    if (cos < -0.5) moved.push({ x: p.x + before.x * distance, y: p.y + before.y * distance }, { x: p.x + after.x * distance, y: p.y + after.y * distance });
    else moved.push({ x: p.x + (before.x + after.x) * distance / (1 + cos), y: p.y + (before.y + after.y) * distance / (1 + cos) });
  });
  return moved;
}

/** Positions régulières le long d'une ligne, avec le sens du parcours. Une ligne courte reçoit une flèche en son milieu. */
export function arrowsAlong(points: Pixel[], spacing: number, keep: (point: Pixel) => boolean = () => true): Arrow[] {
  const lengths = points.slice(1).map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  if (total < 24) return [];
  const step = Math.min(spacing, total);
  const arrows: Arrow[] = [];
  let travelled = 0, next = step / 2;
  lengths.forEach((length, i) => {
    if (!length) return;
    const a = points[i], dx = (points[i + 1].x - a.x) / length, dy = (points[i + 1].y - a.y) / length;
    for (; next <= travelled + length; next += step) {
      const point = { x: a.x + dx * (next - travelled), y: a.y + dy * (next - travelled) };
      if (keep(point)) arrows.push({ ...point, dx, dy });
    }
    travelled += length;
  });
  return arrows;
}

/** Triangle pointant dans le sens du parcours. */
export function arrowTriangle({ x, y, dx, dy }: Arrow, size: number, half = size): Pixel[] {
  const backX = x - dx * size, backY = y - dy * size;
  return [{ x: x + dx * size, y: y + dy * size }, { x: backX - dy * half, y: backY + dx * half }, { x: backX + dy * half, y: backY - dx * half }];
}
