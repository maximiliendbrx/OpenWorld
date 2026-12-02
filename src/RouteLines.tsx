import { useMemo, useState } from 'react';
import L from 'leaflet';
import { Polygon, Polyline, useMapEvents } from 'react-leaflet';
import { arrowTriangle, arrowsAlong, offsetLine, type Pixel } from './lineGeometry';
import type { RouteSection } from './routing';

/** Vert de l'aller, orange du retour (repris pour le bouton « Mode retour » dans style.css). */
const OUT_COLOR = '#207256', RETURN_COLOR = '#ea580c';
/** En pixels : épaisseur des traits, écart au milieu de la route, distance entre flèches, demi-longueur et demi-largeur d'une flèche. */
const WIDTH = 3.5, SIDE = 2.5, SPACING = 100, ARROW_LENGTH = 6.5, ARROW_HALF = 5.5, MARGIN = 100;

/** Le tracé et ses flèches de sens. Avec un retour, aller et retour sont dessinés chacun à droite de leur sens. */
export default function RouteLines({ sections }: { sections: RouteSection[] }) {
  const [, setMoves] = useState(0);
  const map = useMapEvents({ moveend: () => setMoves(n => n + 1), zoomend: () => setMoves(n => n + 1) });
  const zoom = map.getZoom();
  const lines = useMemo(() => {
    const side = sections.some(section => section.back) ? SIDE : 0;
    return sections.map(section => {
      const pixels = offsetLine(L.LineUtil.simplify(section.line.map(at => map.project(at, zoom)), 1.5), side);
      return { back: section.back, pixels, positions: pixels.map(p => map.unproject(L.point(p.x, p.y), zoom)) };
    });
  }, [sections, zoom, map]);
  // Les flèches ne sont calculées que près de la zone visible : un très long parcours en compterait des milliers.
  const view = map.getPixelBounds();
  const visible = (p: Pixel) => p.x > view.min!.x - MARGIN && p.x < view.max!.x + MARGIN && p.y > view.min!.y - MARGIN && p.y < view.max!.y + MARGIN;
  const triangles = (back: boolean) => lines.filter(line => line.back === back).flatMap(line => arrowsAlong(line.pixels, SPACING, visible))
    .map(arrow => [arrowTriangle(arrow, ARROW_LENGTH, ARROW_HALF).map(p => map.unproject(L.point(p.x, p.y), zoom))]);
  return <>
    {lines.map((line, i) => <Polyline key={`line-${i}`} positions={line.positions} interactive={false} smoothFactor={1} pathOptions={{ color: line.back ? RETURN_COLOR : OUT_COLOR, weight: WIDTH, opacity: 0.95 }}/>)}
    {[false, true].map(back => <Polygon key={`arrows-${back}`} positions={triangles(back)} interactive={false} pathOptions={{ color: '#fff', weight: 1, fillColor: back ? RETURN_COLOR : OUT_COLOR, fillOpacity: 1 }}/>)}
  </>;
}
