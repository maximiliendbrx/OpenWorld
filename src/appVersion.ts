/** Fichiers principaux d’une page publiée : leur nom change à chaque nouvelle version. */
export function mainAssets(text: string): string[] {
  return [...new Set(text.match(/assets\/index-[A-Za-z0-9_-]+\.(?:js|css)/g) ?? [])];
}

/** Vrai si la page servie maintenant demande un fichier que la page ouverte n’a pas chargé. */
export function isNewerVersion(loaded: string[], servedPage: string): boolean {
  return loaded.length > 0 && mainAssets(servedPage).some(asset => !loaded.includes(asset));
}
