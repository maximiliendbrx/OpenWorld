/** Nom de fichier tiré du nom d’un parcours ; `stage` (à partir de 0) quand une seule étape est concernée. */
export function fileName(name: string, stage: number | null, extension: string, suffix = ''): string {
  return `${name.replace(/[^a-zA-Z0-9à-ÿ_-]+/g, '-').slice(0, 70) || 'horizonsgpx'}${stage === null ? '' : `-etape-${stage + 1}`}${suffix}.${extension}`;
}
export const gpxFileName = (name: string, stage: number | null = null) => fileName(name, stage, 'gpx');
export function downloadBlob(blob: Blob, file: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = file; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function downloadGpx(gpx: string, name: string, stage: number | null = null): void {
  downloadBlob(new Blob([gpx], { type: 'application/gpx+xml' }), gpxFileName(name, stage));
}
