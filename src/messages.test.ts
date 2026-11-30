import { expect, it } from 'vitest';
import { MESSAGE_MAX_LENGTH, currentPage, isSendable, messageError } from './messages';

it('refuse un message vide ou trop court', () => {
  expect(isSendable('')).toBe(false);
  expect(isSendable('    ')).toBe(false);
  expect(isSendable('abcd')).toBe(false);
  expect(isSendable('👍👍👍')).toBe(false);
  expect(isSendable('Merci !')).toBe(true);
});
it('refuse un message trop long', () => {
  expect(isSendable('a'.repeat(MESSAGE_MAX_LENGTH))).toBe(true);
  expect(isSendable('a'.repeat(MESSAGE_MAX_LENGTH + 1))).toBe(false);
});
it('explique l’échec en français', () => {
  expect(messageError('rate_limited')).toContain('beaucoup de messages');
  expect(messageError('unauthorized')).toContain('Reconnectez-vous');
  expect(messageError('autre')).toContain('Votre texte est conservé');
});
it('ne transmet pas les paramètres de l’adresse', () => {
  expect(currentPage({ origin: 'https://horizonsgpx.com', pathname: '/' })).toBe('https://horizonsgpx.com/');
});
