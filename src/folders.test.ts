import { expect, it } from 'vitest';
import { folderPath, isFolderRecords, itemFolder, mergeFolderRecords, putItem, type FolderRecord } from './folders';
const base: FolderRecord[] = [{ id:'alpes', type:'folder', area:'routes', name:'Alpes', parentId:null, updatedAt:'2026-01-01' }, { id:'cols', type:'folder', area:'routes', name:'Cols', parentId:'alpes', updatedAt:'2026-01-01' }];
it('range une carte dans un sous-dossier et la retrouve à la racine après déplacement', () => {
  const moved = putItem(base, 'routes', 'route-1', 'cols', '2026-01-02');
  expect(isFolderRecords(moved)).toBe(true);
  expect(folderPath(moved, 'routes', 'cols').map(x => x.name)).toEqual(['Alpes', 'Cols']);
  expect(itemFolder(moved, 'routes', 'route-1')).toBe('cols');
  expect(itemFolder(putItem(moved, 'routes', 'route-1', null, '2026-01-03'), 'routes', 'route-1')).toBeNull();
  expect(itemFolder(moved, 'kmz', 'route-1')).toBeNull();
});
it('respecte une suppression connue et conserve les ajouts faits ailleurs', () => {
  const remote: FolderRecord[] = [base[0], base[1], { id:'new', type:'folder', area:'kmz', name:'Points', parentId:null, updatedAt:'2026-01-02' }];
  const merged = mergeFolderRecords({ alpes:'0|2026-01-01', cols:'0|2026-01-01' }, [base[0]], remote);
  expect(merged.map(x => x.id).sort()).toEqual(['alpes', 'new']);
});
