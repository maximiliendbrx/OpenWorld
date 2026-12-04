/** Nom de fichier d’un parcours exporté ; `stage` (à partir de 0) quand seule une étape est exportée. */
export function gpxFileName(name: string, stage: number | null = null): string {
  return `${name.replace(/[^a-zA-Z0-9à-ÿ_-]+/g, '-').slice(0, 70) || 'horizonsgpx'}${stage === null ? '' : `-etape-${stage + 1}`}.gpx`;
}
export function downloadGpx(gpx: string, name: string, stage: number | null = null): void {
  const url = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }));
  const link = document.createElement('a'); link.href = url; link.download = gpxFileName(name, stage); link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
