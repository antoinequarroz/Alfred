import { useEffect, useRef, useState } from 'react';
import type { SuiteApp } from '../../shared/suite-apps';
import { api } from './api';

/** Le menu des apps de la suite PostMelo, à côté du logo : un clic vers StickUp, TickUp, Cairn… */
export function SuiteMenu() {
  const [apps, setApps] = useState<SuiteApp[]>([]);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.suiteApps().then(setApps, () => setApps([]));
  }, []);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  if (!apps.length) return null;
  return (
    <div ref={box} className="suite-menu">
      <button
        type="button"
        className={open ? 'suite-btn open' : 'suite-btn'}
        onClick={() => setOpen(!open)}
        aria-label="Apps de la suite PostMelo"
        aria-expanded={open}
        title="Apps PostMelo"
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <rect x="2.5" y="2.5" width="4.25" height="4.25" rx="1" />
          <rect x="9.25" y="2.5" width="4.25" height="4.25" rx="1" />
          <rect x="2.5" y="9.25" width="4.25" height="4.25" rx="1" />
          <rect x="9.25" y="9.25" width="4.25" height="4.25" rx="1" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="suite-pop">
          <p className="suite-title">Suite PostMelo</p>
          {apps.map((app) => (
            <a key={app.slug} role="menuitem" href={app.url} className="suite-item">
              <span className="logo" aria-hidden="true">
                <img className="logo-light" src={`/brand/${app.slug}/icon-light-128.png`} alt="" width={128} height={128} draggable={false} />
                <img className="logo-dark" src={`/brand/${app.slug}/icon-dark-128.png`} alt="" width={128} height={128} draggable={false} />
              </span>
              <span className="suite-text">
                <span className="suite-name">{app.name}</span>
                <span className="suite-role">{app.role}</span>
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
