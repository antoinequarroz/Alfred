import type { CairnNote, LinkedNotes, Occurrence } from '../shared/types.js';
import { expand } from './ics.js';
import type { EventRow, Store } from './store.js';

// Alfred dans la suite PostMelo, côté Cairn (CAIRN-175) :
// - chaque événement a une adresse stable, https://alfred…/evenements/<uid>[/<occurrence>], qui
//   rouvre l'événement dans Alfred (c'est le « lien retour » écrit dans la note) ;
// - le bouton « Note de réunion » ouvre https://cairn…/notes/reunion?titre=&date=&fin=&lien= ;
// - la rubrique « Notes liées » demande à Cairn, de serveur à serveur avec SUITE_TOKEN, les notes
//   qui renvoient vers cette adresse (GET /api/links?url=). Le jeton ne quitte jamais le serveur.

export const EVENT_PATH = '/evenements/';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const INSTANT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{3})?Z$/;
const SLUG_INSTANT_RE = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/;

/**
 * Segment d'adresse d'une occurrence : « 2026-11-19 » pour une journée entière,
 * « 20261119T130000Z » pour un instant (pas de « : » à encoder).
 */
export function occurrenceSlug(occurrenceId: string): string | null {
  if (DATE_RE.test(occurrenceId)) return occurrenceId;
  const m = INSTANT_RE.exec(occurrenceId);
  return m ? `${m[1]}${m[2]}${m[3]}T${m[4]}${m[5]}${m[6]}Z` : null;
}

/** L'inverse : l'identifiant d'occurrence tel qu'Alfred l'emploie (instant ISO avec millisecondes, ou date). */
export function occurrenceFromSlug(slug: string): string | null {
  if (DATE_RE.test(slug)) return slug;
  const m = SLUG_INSTANT_RE.exec(slug);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.000Z`;
  return Number.isNaN(new Date(iso).getTime()) ? null : iso;
}

/** encodeURIComponent, plus !'()* : l'adresse ne contient que des caractères sûrs dans du Markdown. */
const encodeSegment = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Adresse d'un événement (ou d'une occurrence d'une série), relative à l'origine d'Alfred. */
export function eventPath(uid: string, occurrenceId: string | null): string {
  const slug = occurrenceId ? occurrenceSlug(occurrenceId) : null;
  return `${EVENT_PATH}${encodeSegment(uid)}${slug ? `/${slug}` : ''}`;
}

/** Ce que désigne un chemin /evenements/<uid>[/<occurrence>], ou null. */
export function parseEventPath(path: string): { uid: string; occurrenceId: string | null } | null {
  if (!path.startsWith(EVENT_PATH) || path.length > 1200) return null;
  const parts = path.slice(EVENT_PATH.length).replace(/\/+$/, '').split('/');
  if (parts.length < 1 || parts.length > 2 || !parts[0]) return null;
  let uid: string;
  try {
    uid = decodeURIComponent(parts[0]);
  } catch {
    return null;
  }
  if (!uid || uid.length > 1000 || /[\u0000-\u001f]/.test(uid)) return null;
  if (parts.length === 1) return { uid, occurrenceId: null };
  const occurrenceId = occurrenceFromSlug(parts[1]);
  return occurrenceId ? { uid, occurrenceId } : null;
}

/** « 2026-11-19T14:00:00+01:00 » : l'instant dans le fuseau d'Alfred, avec son décalage. */
export function isoWithOffset(instant: string, timeZone: string): string {
  const d = new Date(instant);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
      hourCycle: 'h23', timeZoneName: 'longOffset',
    }).formatToParts(d).map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  const offset = /GMT([+-]\d{2}:\d{2})/.exec(parts.timeZoneName ?? '')?.[1] ?? '+00:00';
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset === '+00:00' && timeZone === 'UTC' ? 'Z' : offset}`;
}

/** Adresse de la page « Note de réunion » de Cairn pour une occurrence. */
export function meetingUrl(cairnUrl: string, occ: Occurrence, link: string, timeZone: string): string {
  const q = new URLSearchParams({ titre: (occ.title || 'Réunion').slice(0, 200) });
  if (occ.allDay) {
    q.set('date', occ.start);
  } else {
    q.set('date', isoWithOffset(occ.start, timeZone));
    q.set('fin', isoWithOffset(occ.end, timeZone));
  }
  q.set('lien', link);
  return `${cairnUrl}/notes/reunion?${q.toString().replace(/\+/g, '%20')}`;
}

const DAY = 86_400_000;

/**
 * L'occurrence que désigne une adresse : l'occurrence d'origine `occurrenceId` d'une série
 * (même déplacée de quelques semaines), sinon l'événement lui-même, sinon la prochaine occurrence.
 */
export function findOccurrence(store: Store, ev: EventRow, occurrenceId: string | null, now = new Date()): Occurrence | null {
  const row = store.db.get<{ start_at: string | null; end_at: string | null; recurring: number }>(
    'SELECT start_at, end_at, recurring FROM events WHERE id = ? AND space_id = ?', ev.id, store.db.spaceId);
  const list = (from: number, to: number) =>
    expand(ev.ics, new Date(from), new Date(to)).map((o) => ({ eventId: ev.id, calendarId: ev.calendar_id, ...o }));
  try {
    if (occurrenceId) {
      const at = DATE_RE.test(occurrenceId) ? new Date(`${occurrenceId}T12:00:00Z`).getTime() : new Date(occurrenceId).getTime();
      if (Number.isNaN(at)) return null;
      const found = list(at - 60 * DAY, at + 60 * DAY).find((o) => o.occurrenceId === occurrenceId);
      if (found) return found;
    }
    const start = row?.start_at ? new Date(row.start_at).getTime() : NaN;
    if (Number.isNaN(start)) return null;
    if (Number(row?.recurring) !== 1) return list(start - DAY, start + 400 * DAY)[0] ?? null;
    const from = Math.max(start - DAY, now.getTime() - DAY);
    return list(from, from + 400 * DAY)[0] ?? list(start - DAY, start + 400 * DAY)[0] ?? null;
  } catch {
    return null;
  }
}

export interface CairnOptions {
  /** Adresse de Cairn, sans barre finale. */
  url: string;
  /** Secret partagé avec Cairn (SUITE_TOKEN, 32 caractères au moins). Vide : pas de notes liées. */
  token: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** Client de Cairn pour les notes liées. Rien n'est envoyé sans SUITE_TOKEN. */
export class CairnLinks {
  private readonly origin: string | null;

  constructor(private readonly opts: CairnOptions) {
    try {
      const u = new URL(opts.url);
      this.origin = u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
    } catch {
      this.origin = null;
    }
  }

  get configured(): boolean {
    return Boolean(this.origin && this.opts.token.length >= 32);
  }

  /** Notes de Cairn qui renvoient vers `target` (titres et adresses seulement). */
  async notesFor(target: string): Promise<LinkedNotes> {
    if (!this.configured) return { state: 'off' };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.opts.timeoutMs ?? 5000);
    try {
      const res = await (this.opts.fetch ?? fetch)(`${this.origin}/api/links?url=${encodeURIComponent(target)}`, {
        headers: { authorization: `Bearer ${this.opts.token}`, accept: 'application/json' },
        // Une redirection (ancienne adresse de Cairn) ferait perdre le jeton : CAIRN_URL doit être la bonne.
        redirect: 'manual',
        signal: controller.signal,
      });
      if (res.status >= 300 && res.status < 400) return { state: 'error', message: 'Cairn redirige ailleurs : vérifie CAIRN_URL' };
      if (res.status === 401 || res.status === 403) return { state: 'error', message: 'Cairn refuse le jeton : vérifie SUITE_TOKEN des deux côtés' };
      if (!res.ok) return { state: 'error', message: `Cairn ne répond pas (${res.status})` };
      const body = (await res.json()) as { notes?: unknown };
      const notes = Array.isArray(body.notes) ? body.notes.flatMap((n) => this.toNote(n)) : [];
      return { state: 'ok', notes: notes.slice(0, 20) };
    } catch {
      return { state: 'error', message: 'Cairn est injoignable pour l’instant' };
    } finally {
      clearTimeout(timer);
    }
  }

  /** Une note reçue, gardée seulement si son adresse mène bien à Cairn. */
  private toNote(raw: unknown): CairnNote[] {
    if (!raw || typeof raw !== 'object') return [];
    const n = raw as Record<string, unknown>;
    if (typeof n.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(n.id)) return [];
    const url = `${this.origin}/notes/${n.id}`;
    return [{
      id: n.id,
      title: typeof n.title === 'string' ? n.title.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 200) : '',
      updatedAt: typeof n.updatedAt === 'string' ? n.updatedAt.slice(0, 40) : '',
      url,
    }];
  }
}
