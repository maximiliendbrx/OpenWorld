export type Box = { left: number; top: number; width: number; height: number };
export type Arrow = { path: string; head: string };

/**
 * Flèche arrondie qui part de la fenêtre d’annonce et remonte jusque sous le bouton à montrer (coordonnées écran).
 * `null` quand la place manque : le bouton reste alors seulement entouré.
 */
export function noticeArrow(button: Box, card: Box): Arrow | null {
  const x = Math.round(button.left + button.width / 2), y = Math.round(button.top + button.height + 14);
  const right = card.left + card.width, side = Math.round(card.top + 70);
  let path: string;
  if (x - right >= 60 && side - y >= 40) {
    // De la place à droite : un grand arrondi depuis le côté de la fenêtre.
    path = `M ${Math.round(right + 14)} ${side} Q ${x} ${side} ${x} ${y}`;
  } else {
    const gap = card.top - 8 - y;
    if (gap < 25) return null;
    const from = Math.round(Math.min(Math.max(x - 100, card.left + 40), right - 40)), top = Math.round(card.top - 8);
    path = `M ${from} ${top} C ${from} ${Math.round(top - gap * 0.8)} ${x} ${Math.round(y + gap * 0.8)} ${x} ${y}`;
  }
  return { path, head: `M ${x - 10} ${y + 12} L ${x} ${y} L ${x + 10} ${y + 12}` };
}
