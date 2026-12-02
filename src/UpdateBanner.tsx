import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { isNewerVersion, mainAssets } from './appVersion';

const EVERY = 5 * 60_000, AT_LEAST = 60_000;

/** Prévient une page restée ouverte qu’une nouvelle version du site a été publiée. */
export default function UpdateBanner() {
  const [available, setAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    const loaded = mainAssets([...document.querySelectorAll('script[src], link[rel="stylesheet"]')].map(element => element.getAttribute('src') ?? element.getAttribute('href')).join(' '));
    if (!loaded.length) return; // en développement, les fichiers n'ont pas ces noms
    let alive = true, last = Date.now();
    const check = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < AT_LEAST) return;
      last = Date.now();
      try {
        const response = await fetch('./', { cache: 'no-store' });
        if (response.ok && isNewerVersion(loaded, await response.text()) && alive) setAvailable(true);
      } catch { /* hors connexion : nouvel essai plus tard */ }
    };
    const timer = setInterval(() => void check(), EVERY);
    const back = () => void check();
    document.addEventListener('visibilitychange', back);
    window.addEventListener('focus', back);
    return () => { alive = false; clearInterval(timer); document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, []);
  if (!available || dismissed) return null;
  return <div className="update-banner" role="status">
    <span>Une nouvelle version est disponible.</span>
    <button type="button" className="update-reload" onClick={() => window.location.reload()}><RefreshCw size={15}/> Recharger</button>
    <button type="button" className="update-later" aria-label="Plus tard" title="Plus tard" onClick={() => setDismissed(true)}><X size={15}/></button>
  </div>;
}
