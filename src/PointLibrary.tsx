import { useBrowserState } from './browserHistory';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, Eye, EyeOff, FolderPlus, MapPin, Pencil, Trash2, Upload, X, Crosshair } from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import { DEFAULT_ICON, ICON_GROUPS, MAX_COLLECTIONS, MAX_COLLECTION_POINTS, MAX_LIBRARY_POINTS, collectionFromFile, collectionToKmz, type Collection, type LibraryPoint } from './library';

export function IconPicker({ value, onChange }: { value: string; onChange: (icon: string) => void }) {
  const [custom, setCustom] = useState('');
  return <div className="icon-picker">
    {ICON_GROUPS.map(group => <div key={group.label} className="icon-group"><span>{group.label}</span><div>{group.icons.map(icon => <button key={icon} type="button" className={icon === value ? 'selected' : ''} aria-label={`Icône ${icon}`} aria-pressed={icon === value} onClick={() => onChange(icon)}>{icon}</button>)}</div></div>)}
    <div className="icon-custom"><input value={custom} maxLength={8} placeholder="Autre émoticône…" aria-label="Autre émoticône" onChange={e => setCustom(e.target.value)}/><button type="button" disabled={!custom.trim()} onClick={() => { onChange(custom.trim()); setCustom(''); }}>Utiliser</button></div>
  </div>;
}

const safeFile = (name: string) => name.replace(/[^a-zA-Z0-9à-ÿ_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'points';

export default function PointLibrary({ library, onChange, activeIds, onToggle, onClose, onPlace, onFocus, initialEdit, initialCollection = null, showToggle = true }: { library: Collection[]; onChange: (next: Collection[]) => void; activeIds: string[]; onToggle: (id: string) => void; onClose: () => void; onPlace: (collectionId: string) => void; onFocus: (points: LibraryPoint[]) => void; initialEdit?: { collectionId: string; pointId: string } | null; initialCollection?: string | null; showToggle?: boolean }) {
  const [openId, setOpenId] = useBrowserState<string | null>(`points.collection.${initialEdit?.collectionId ?? initialCollection ?? 'all'}`, initialEdit?.collectionId ?? initialCollection);
  const [editId, setEditId] = useBrowserState<string | null>(`points.edit.${initialEdit?.collectionId ?? initialCollection ?? 'all'}`, initialEdit?.pointId ?? null);
  const [newName, setNewName] = useState('');
  const [message, setMessage] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const total = library.reduce((sum, c) => sum + c.points.length, 0);
  const collection = library.find(c => c.id === openId) ?? null;
  const point = collection?.points.find(p => p.id === editId) ?? null;
  useEffect(() => { if (openId && !collection) { setOpenId(null); setEditId(null); } }, [openId, collection]);

  const patchCollection = (id: string, patch: (c: Collection) => Collection) => onChange(library.map(c => c.id === id ? { ...patch(c), updatedAt: new Date().toISOString() } : c));
  const patchPoint = (patch: Partial<LibraryPoint>) => { if (collection && point) patchCollection(collection.id, c => ({ ...c, points: c.points.map(p => p.id === point.id ? { ...p, ...patch } : p) })); };
  const createCollection = () => {
    const name = newName.trim();
    if (!name) { setMessage('Donnez un nom à la liste.'); return; }
    if (library.length >= MAX_COLLECTIONS) { setMessage(`Limite de ${MAX_COLLECTIONS} listes atteinte.`); return; }
    const created: Collection = { id: crypto.randomUUID(), name: name.slice(0, 100), updatedAt: new Date().toISOString(), points: [] };
    onChange([created, ...library]); setNewName(''); setOpenId(created.id); setMessage('');
  };
  const importFile = async (f: File) => {
    setMessage('');
    if (f.size > 30 * 1024 * 1024) { setMessage('Le fichier dépasse la limite de 30 Mo.'); return; }
    if (library.length >= MAX_COLLECTIONS) { setMessage(`Limite de ${MAX_COLLECTIONS} listes atteinte.`); return; }
    try {
      const imported = collectionFromFile(new Uint8Array(await f.arrayBuffer()), f.name);
      if (imported.points.length > MAX_COLLECTION_POINTS) throw new Error(`Ce fichier contient plus de ${MAX_COLLECTION_POINTS} points.`);
      if (total + imported.points.length > MAX_LIBRARY_POINTS) throw new Error(`Votre bibliothèque est limitée à ${MAX_LIBRARY_POINTS} points au total.`);
      onChange([imported, ...library]); onToggle(imported.id); onFocus(imported.points);
      setMessage(`« ${imported.name} » importé : ${imported.points.length} point${imported.points.length > 1 ? 's' : ''}, affiché${imported.points.length > 1 ? 's' : ''} sur la carte.`);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Impossible de lire ce fichier.'); }
  };
  const download = (c: Collection) => {
    const url = URL.createObjectURL(new Blob([collectionToKmz(c)], { type: 'application/vnd.google-earth.kmz' }));
    const link = document.createElement('a'); link.href = url; link.download = `${safeFile(c.name)}.kmz`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const [confirm, setConfirm] = useState<{ title: string; message: string; run: () => void } | null>(null);
  const removeCollection = (c: Collection) => setConfirm({ title: `Supprimer « ${c.name} » ?`, message: `La liste et ses ${c.points.length} point${c.points.length > 1 ? 's' : ''} seront définitivement supprimés. Cette action est irréversible.`, run: () => { if (activeIds.includes(c.id)) onToggle(c.id); onChange(library.filter(x => x.id !== c.id)); } });
  const removePoint = () => { if (!collection || !point) return; const target = point, owner = collection; setConfirm({ title: `Supprimer « ${target.name || 'ce point'} » ?`, message: 'Ce point sera définitivement supprimé de la liste.', run: () => { patchCollection(owner.id, c => ({ ...c, points: c.points.filter(p => p.id !== target.id) })); setEditId(null); } }); };

  return <div className="modal-backdrop" onClick={onClose}><div className="help-modal library-modal" role="dialog" aria-modal="true" aria-label="Mes points clés" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
    <button autoFocus className="modal-close icon-button" aria-label="Fermer" onClick={onClose}><X/></button>
    {!collection && <>
      <h2>Mes points clés</h2>
      <p>Gardez ici vos lieux importants (cols, points de vue, ravitaillements…). Pour importer des points clés, utilisez un fichier au format KMZ. Vous pouvez aussi créer une liste.</p>
      <div className="lib-actions"><input ref={file} type="file" accept=".kmz,.kml,application/vnd.google-earth.kmz,application/vnd.google-earth.kml+xml" hidden onChange={e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f) void importFile(f); }}/><button className="import-button" onClick={() => file.current?.click()}><Upload size={16}/> Importer un fichier KMZ</button></div>
      <div className="lib-new"><input value={newName} maxLength={100} placeholder="Créer une liste (ex. Cols des Alpes)" aria-label="Nom de la nouvelle liste" onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') createCollection(); }}/><button onClick={createCollection}><FolderPlus size={16}/> Créer</button></div>
      {message && <p className="storage-notice" role="status">{message}</p>}
      {library.length === 0 ? <p className="lib-empty">Aucune liste pour le moment. Importez un fichier ou créez votre première liste.</p> : <ul className="lib-list">{library.map(c => <li key={c.id}>
        <button className="lib-open" onClick={() => setOpenId(c.id)}><span className="lib-icons">{[...new Set(c.points.map(p => p.icon))].slice(0, 4).join('') || '📂'}</span><span><strong>{c.name}</strong><small>{c.points.length} point{c.points.length > 1 ? 's' : ''}</small></span></button>
        {showToggle && <button className={`lib-eye${activeIds.includes(c.id) ? ' on' : ''}`} aria-pressed={activeIds.includes(c.id)} title={activeIds.includes(c.id) ? 'Retirer de la carte' : 'Afficher sur la carte'} onClick={() => onToggle(c.id)}>{activeIds.includes(c.id) ? <Eye size={16}/> : <EyeOff size={16}/>}<span>{activeIds.includes(c.id) ? 'Affichée' : 'Afficher'}</span></button>}
        <button className="icon-button" aria-label={`Télécharger ${c.name} en KMZ`} title="Télécharger en KMZ" onClick={() => download(c)}><Download size={16}/></button>
        <button className="icon-button" aria-label={`Supprimer ${c.name}`} title="Supprimer" onClick={() => removeCollection(c)}><Trash2 size={16}/></button>
      </li>)}</ul>}
      <div className="help-note">Une liste « Affichée » apparaît sur la carte du parcours en cours.</div>
    </>}
    {collection && !point && <>
      <button className="lib-back" onClick={() => { setOpenId(null); setMessage(''); setRenaming(false); }}><ArrowLeft size={16}/> Mes points clés</button>
      {!renaming ? <div className="lib-title"><h2>{collection.name || 'Sans nom'}</h2><button className="lib-rename" aria-label="Renommer la liste" title="Renommer" onClick={() => { setDraftName(collection.name); setRenaming(true); }}><Pencil size={15}/> Renommer</button></div>
        : <div className="lib-title editing"><input id="coll-name" className="lib-input" autoFocus aria-label="Nouveau nom de la liste" value={draftName} maxLength={100} onChange={e => setDraftName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (draftName.trim()) { patchCollection(collection.id, c => ({ ...c, name: draftName.trim() })); setRenaming(false); } } if (e.key === 'Escape') { e.stopPropagation(); setRenaming(false); } }}/><button className="lib-ok" disabled={!draftName.trim()} onClick={() => { patchCollection(collection.id, c => ({ ...c, name: draftName.trim() })); setRenaming(false); }}>Valider</button><button className="lib-cancel" onClick={() => setRenaming(false)}>Annuler</button></div>}
      <div className="lib-actions"><button className="import-button" onClick={() => onPlace(collection.id)}><Crosshair size={16}/> Placer un point sur la carte</button><button className="import-button" onClick={() => download(collection)}><Download size={16}/> Télécharger en KMZ</button>{showToggle && <button className={`import-button${activeIds.includes(collection.id) ? ' on' : ''}`} onClick={() => onToggle(collection.id)}>{activeIds.includes(collection.id) ? <><EyeOff size={16}/> Retirer de la carte</> : <><Eye size={16}/> Afficher sur la carte</>}</button>}</div>
      {collection.points.length === 0 ? <p className="lib-empty">Aucun point. Touchez « Placer un point sur la carte », puis l’endroit voulu.</p> : <ul className="lib-points">{collection.points.map(p => <li key={p.id}><button onClick={() => setEditId(p.id)}><span className="lib-emoji">{p.icon}</span><span><strong>{p.name || 'Sans nom'}</strong><small>{p.lat.toFixed(4)}, {p.lng.toFixed(4)}</small></span></button>{showToggle && <button className="icon-button" aria-label={`Voir ${p.name} sur la carte`} title="Voir sur la carte" onClick={() => { onFocus([p]); if (!activeIds.includes(collection.id)) onToggle(collection.id); onClose(); }}><MapPin size={16}/></button>}</li>)}</ul>}
    </>}
    {collection && point && <>
      <button className="lib-back" onClick={() => setEditId(null)}><ArrowLeft size={16}/> {collection.name}</button>
      <h2><span className="lib-emoji big">{point.icon}</span> Modifier le point</h2>
      <label className="lib-label" htmlFor="pt-name">Nom</label>
      <input id="pt-name" className="lib-input" value={point.name} maxLength={120} onChange={e => patchPoint({ name: e.target.value })}/>
      <label className="lib-label" htmlFor="pt-desc">Note (facultatif)</label>
      <textarea id="pt-desc" className="lib-input" rows={3} maxLength={500} value={point.description ?? ''} onChange={e => patchPoint({ description: e.target.value || undefined })}/>
      <span className="lib-label">Icône</span>
      <IconPicker value={point.icon} onChange={icon => patchPoint({ icon: icon || DEFAULT_ICON })}/>
      <div className="lib-coords"><label>Latitude<input type="number" step="0.00001" value={point.lat} onChange={e => { const v = Number(e.target.value); if (Number.isFinite(v) && Math.abs(v) <= 90) patchPoint({ lat: v }); }}/></label><label>Longitude<input type="number" step="0.00001" value={point.lng} onChange={e => { const v = Number(e.target.value); if (Number.isFinite(v) && Math.abs(v) <= 180) patchPoint({ lng: v }); }}/></label></div>
      <div className="lib-actions"><button className="import-button" onClick={() => setEditId(null)}>Terminé</button><button className="danger-button" onClick={removePoint}><Trash2 size={15}/> Supprimer ce point</button></div>
    </>}
  </div>{confirm && <ConfirmDialog title={confirm.title} message={confirm.message} onConfirm={() => { const run = confirm.run; setConfirm(null); run(); }} onCancel={() => setConfirm(null)}/>}</div>;
}
