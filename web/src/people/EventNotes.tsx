import { useCallback, useEffect, useState } from 'react';
import type { EventSuiteInfo, LinkInfo } from '../../../shared/types';
import { api } from '../api';
import { ExternalIcon, NoteIcon } from '../icons';
import { LinksPanel } from './Links';
import './people.css';

/** « il y a 5 min », « hier », « 12 nov. » : quand la note a changé pour la dernière fois. */
function updatedLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const min = Math.round((Date.now() - d.getTime()) / 60_000);
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  if (min < 24 * 60) return `il y a ${Math.round(min / 60)} h`;
  return d.toLocaleDateString('fr-CH', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
}

/**
 * Rubrique « Notes liées » d'un événement (CAIRN-175) : le bouton « Note de réunion » qui ouvre
 * Cairn, les notes de Cairn qui renvoient vers l'événement (demandées par le serveur d'Alfred),
 * puis les liens collés à la main. Rechargée au retour sur l'onglet, après création de la note.
 */
export function EventNotes({ eventId, occurrenceId }: { eventId: string; occurrenceId: string | null }) {
  const [info, setInfo] = useState<EventSuiteInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [manual, setManual] = useState<LinkInfo[]>([]);

  const load = useCallback(async () => {
    try {
      setInfo(await api.eventSuite(eventId, occurrenceId));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [eventId, occurrenceId]);

  useEffect(() => {
    void load();
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  const manualUrls = new Set(manual.map((l) => l.url).filter(Boolean));
  const notes = info?.notes.state === 'ok' ? info.notes.notes.filter((n) => !manualUrls.has(n.url)) : [];

  return (
    <div className="ev-notes">
      {info ? (
        <a className="btn small ev-meeting" href={info.meetingUrl} target="_blank" rel="noopener">
          <NoteIcon />Note de réunion
        </a>
      ) : (
        <button type="button" className="btn small ev-meeting" disabled><NoteIcon />Note de réunion</button>
      )}
      {notes.length > 0 && (
        <ul className="pp-link-list">
          {notes.map((n) => (
            <li key={n.id}>
              <span className="pp-link-kind cairn">Note Cairn</span>
              <a href={n.url} target="_blank" rel="noopener" className="pp-link-title">{n.title || 'Sans titre'}<ExternalIcon /></a>
              <span className="ev-note-date">{updatedLabel(n.updatedAt)}</span>
            </li>
          ))}
        </ul>
      )}
      {info?.notes.state === 'error' && <p className="ev-notes-hint">{info.notes.message}</p>}
      {failed && <p className="ev-notes-hint">Notes liées indisponibles pour l’instant.</p>}
      <LinksPanel source={{ eventId }} compact onLinks={setManual} />
    </div>
  );
}
