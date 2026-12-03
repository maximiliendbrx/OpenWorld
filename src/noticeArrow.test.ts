import { expect, it } from 'vitest';
import { noticeArrow } from './noticeArrow';

it('trace un grand arrondi depuis le côté sur un écran large', () => {
  const arrow = noticeArrow({ left: 1130, top: 20, width: 38, height: 34 }, { left: 410, top: 200, width: 460, height: 400 });
  expect(arrow?.path).toBe('M 884 270 Q 1149 270 1149 68');
  expect(arrow?.head).toBe('M 1139 80 L 1149 68 L 1159 80');
});
it('monte depuis le haut de la fenêtre sur un téléphone', () => {
  const arrow = noticeArrow({ left: 248, top: 14, width: 38, height: 34 }, { left: 20, top: 160, width: 335, height: 420 });
  expect(arrow?.path.startsWith('M 167 152 C ')).toBe(true);
  expect(arrow?.path.endsWith('267 62')).toBe(true);
});
it('renonce à la flèche quand la fenêtre touche le bouton', () => {
  expect(noticeArrow({ left: 248, top: 14, width: 38, height: 34 }, { left: 20, top: 70, width: 335, height: 420 })).toBeNull();
});
