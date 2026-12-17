/** Rangement privé des cartes d’accueil, stocké à part des parcours et listes. */
export type FolderArea = 'routes' | 'kmz';
export type FolderRecord = { id: string; updatedAt: string; area: FolderArea; type: 'folder' | 'item'; parentId: string | null; name?: string; itemId?: string };
export const FOLDERS_KEY = 'openworld.folders.v1';
export function isFolderRecords(value: unknown): value is FolderRecord[] {
  if (!Array.isArray(value) || value.length > 3000) return false;
  const ids = new Set<string>();
  return value.every((record: FolderRecord) => {
    if (!record || typeof record.id !== 'string' || record.id.length > 150 || ids.has(record.id) || !['routes', 'kmz'].includes(record.area) || !['folder', 'item'].includes(record.type) || typeof record.updatedAt !== 'string' || (record.parentId !== null && typeof record.parentId !== 'string')) return false;
    ids.add(record.id);
    return record.type === 'folder' ? typeof record.name === 'string' && record.name.length > 0 && record.name.length <= 100 : typeof record.itemId === 'string' && record.itemId.length > 0;
  });
}
export function readFolders(storage: Storage): FolderRecord[] {
  try { const data: unknown = JSON.parse(storage.getItem(FOLDERS_KEY) || '[]'); return isFolderRecords(data) ? data : []; } catch { return []; }
}
export function writeFolders(storage: Storage, records: FolderRecord[]) { storage.setItem(FOLDERS_KEY, JSON.stringify(records)); }
export function folderPath(records: FolderRecord[], area: FolderArea, id: string | null): FolderRecord[] {
  const path: FolderRecord[] = [], seen = new Set<string>();
  while (id && !seen.has(id)) { seen.add(id); const folder = records.find(r => r.id === id && r.type === 'folder' && r.area === area); if (!folder) break; path.unshift(folder); id = folder.parentId; }
  return path;
}
export function itemFolder(records: FolderRecord[], area: FolderArea, itemId: string): string | null {
  const id = records.find(r => r.type === 'item' && r.area === area && r.itemId === itemId)?.parentId;
  return id && records.some(r => r.id === id && r.type === 'folder' && r.area === area) ? id : null;
}
export function putItem(records: FolderRecord[], area: FolderArea, itemId: string, parentId: string | null, now: string): FolderRecord[] {
  const id = `item:${area}:${itemId}`;
  return [...records.filter(r => r.id !== id), { id, area, type: 'item', itemId, parentId, updatedAt: now }];
}
export function mergeFolderRecords(base: Record<string, string> | undefined, local: FolderRecord[], remote: FolderRecord[]): FolderRecord[] {
  const a = new Map(local.map(r => [r.id, r])), b = new Map(remote.map(r => [r.id, r]));
  return [...new Set([...a.keys(), ...b.keys()])].flatMap(id => {
    const left = a.get(id), right = b.get(id), known = base?.[id];
    if (!left || !right) { const only = (left ?? right)!; return known === `0|${only.updatedAt}` ? [] : [only]; }
    return [left.updatedAt >= right.updatedAt ? left : right];
  });
}
