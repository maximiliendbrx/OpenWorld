import { describe, expect, it } from 'vitest';
import { isNewerVersion, mainAssets } from './appVersion';

const page = (js: string, css: string) => `<script type="module" crossorigin src="./assets/index-${js}.js"></script><link rel="stylesheet" crossorigin href="./assets/index-${css}.css">`;
const loaded = mainAssets(page('AbC_1', 'xY-2'));

describe('nouvelle version du site', () => {
  it('repère les fichiers principaux d’une page', () => {
    expect(loaded).toEqual(['assets/index-AbC_1.js', 'assets/index-xY-2.css']);
  });
  it('ne signale rien tant que la page servie est la même', () => {
    expect(isNewerVersion(loaded, page('AbC_1', 'xY-2'))).toBe(false);
  });
  it('signale un nouveau script comme une nouvelle feuille de style', () => {
    expect(isNewerVersion(loaded, page('Neuf', 'xY-2'))).toBe(true);
    expect(isNewerVersion(loaded, page('AbC_1', 'Neuf'))).toBe(true);
  });
  it('ignore une réponse qui n’est pas la page du site, et le mode développement', () => {
    expect(isNewerVersion(loaded, '<h1>Connexion au réseau Wi-Fi</h1>')).toBe(false);
    expect(isNewerVersion([], page('Neuf', 'Neuf'))).toBe(false);
  });
});
