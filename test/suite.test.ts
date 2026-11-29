// Suite PostMelo côté Alfred : note de réunion dans Cairn et notes liées (CAIRN-175).
import { describe, expect, it } from 'vitest';
import type { EventSuiteInfo, Occurrence } from '../shared/types.js';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';
import { hashPassword } from '../server/password.js';
import { CalendarService } from '../server/service.js';
import { Store } from '../server/store.js';
import { CairnLinks, eventPath, isoWithOffset, meetingUrl, occurrenceFromSlug, occurrenceSlug, parseEventPath } from '../server/suite.js';

const TOKEN = 'x'.repeat(40);
const CAIRN = 'https://cairn.example.ch';
const ALFRED = 'https://alfred.example.ch';

type Call = { url: string; auth: string | null };

/** Faux Cairn : répond comme GET /api/links et note chaque appel. */
function fakeCairn(reply: (url: string) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, auth: new Headers(init?.headers).get('authorization') });
    return reply(url);
  }) as typeof fetch;
  return { calls, fetchFn };
}

describe('adresses d’événement', () => {
  it('fait l’aller-retour entre identifiant d’occurrence et adresse', () => {
    expect(occurrenceSlug('2026-11-19T13:00:00.000Z')).toBe('20261119T130000Z');
    expect(occurrenceSlug('2026-11-19')).toBe('2026-11-19');
    expect(occurrenceFromSlug('20261119T130000Z')).toBe('2026-11-19T13:00:00.000Z');
    expect(occurrenceFromSlug('2026-11-19')).toBe('2026-11-19');
    expect(occurrenceFromSlug('20261399T990000Z')).toBeNull();
    expect(occurrenceFromSlug('demain')).toBeNull();
  });

  it('encode l’UID pour qu’il passe tel quel dans un lien Markdown', () => {
    const uid = "A1B2-c3@icloud.com (copie)'!";
    const path = eventPath(uid, '2026-11-19T13:00:00.000Z');
    expect(path).toMatch(/^\/evenements\/[A-Za-z0-9%._~-]+\/20261119T130000Z$/);
    expect(new URL(path, ALFRED).pathname).toBe(path);
    expect(parseEventPath(path)).toEqual({ uid, occurrenceId: '2026-11-19T13:00:00.000Z' });
    expect(parseEventPath(eventPath('simple', null))).toEqual({ uid: 'simple', occurrenceId: null });
    expect(parseEventPath('/evenements/')).toBeNull();
    expect(parseEventPath('/evenements/a/b/c')).toBeNull();
    expect(parseEventPath('/evenements/%E0%A4%A')).toBeNull();
    expect(parseEventPath('/autre/a')).toBeNull();
  });

  it('écrit les heures avec le décalage de Zurich, heure d’hiver et d’été', () => {
    expect(isoWithOffset('2026-11-19T13:00:00.000Z', 'Europe/Zurich')).toBe('2026-11-19T14:00:00+01:00');
    expect(isoWithOffset('2026-07-01T08:30:00.000Z', 'Europe/Zurich')).toBe('2026-07-01T10:30:00+02:00');
    expect(isoWithOffset('2026-07-01T08:30:00.000Z', 'UTC')).toBe('2026-07-01T08:30:00Z');
  });

  it('prépare l’adresse de la note de réunion de Cairn', () => {
    const occ = { title: 'Point hebdo', start: '2026-11-19T13:00:00.000Z', end: '2026-11-19T14:00:00.000Z', allDay: false } as Occurrence;
    const url = new URL(meetingUrl(CAIRN, occ, `${ALFRED}/evenements/abc`, 'Europe/Zurich'));
    expect(url.origin + url.pathname).toBe(`${CAIRN}/notes/reunion`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      titre: 'Point hebdo', date: '2026-11-19T14:00:00+01:00', fin: '2026-11-19T15:00:00+01:00', lien: `${ALFRED}/evenements/abc`,
    });
    expect(url.search).not.toContain('+');
    const day = new URL(meetingUrl(CAIRN, { ...occ, title: '', allDay: true, start: '2026-11-19', end: '2026-11-20' }, `${ALFRED}/evenements/abc`, 'Europe/Zurich'));
    expect(day.searchParams.get('titre')).toBe('Réunion');
    expect(day.searchParams.get('date')).toBe('2026-11-19');
    expect(day.searchParams.has('fin')).toBe(false);
  });
});

describe('notes liées de Cairn', () => {
  it('ne demande rien sans SUITE_TOKEN (ou trop court)', async () => {
    const { calls, fetchFn } = fakeCairn(() => Response.json({ notes: [] }));
    expect(await new CairnLinks({ url: CAIRN, token: '', fetch: fetchFn }).notesFor(`${ALFRED}/evenements/a`)).toEqual({ state: 'off' });
    expect(await new CairnLinks({ url: CAIRN, token: 'court', fetch: fetchFn }).notesFor(`${ALFRED}/evenements/a`)).toEqual({ state: 'off' });
    expect(calls).toHaveLength(0);
  });

  it('envoie le jeton et ne garde que des notes sûres, avec l’adresse de Cairn', async () => {
    const { calls, fetchFn } = fakeCairn(() => Response.json({
      notes: [
        { id: 'J9Nk-DqyLtr3', title: 'Point\nhebdo', updatedAt: '2026-11-19T13:02:11.000Z', url: 'https://ailleurs.example/piege' },
        { id: '../admin', title: 'Piège', updatedAt: '' },
        'n’importe quoi',
      ],
    }));
    const res = await new CairnLinks({ url: `${CAIRN}/`, token: TOKEN, fetch: fetchFn }).notesFor(`${ALFRED}/evenements/a`);
    expect(res).toEqual({ state: 'ok', notes: [{ id: 'J9Nk-DqyLtr3', title: 'Point hebdo', updatedAt: '2026-11-19T13:02:11.000Z', url: `${CAIRN}/notes/J9Nk-DqyLtr3` }] });
    expect(calls).toEqual([{ url: `${CAIRN}/api/links?url=${encodeURIComponent(`${ALFRED}/evenements/a`)}`, auth: `Bearer ${TOKEN}` }]);
  });

  it('explique un refus, une redirection ou une panne', async () => {
    const make = (reply: () => Response | Promise<Response>) => new CairnLinks({ url: CAIRN, token: TOKEN, fetch: fakeCairn(reply).fetchFn });
    expect(await make(() => new Response('', { status: 401 })).notesFor('https://a/b')).toMatchObject({ state: 'error', message: expect.stringContaining('SUITE_TOKEN') });
    expect(await make(() => new Response('', { status: 301, headers: { location: 'https://x' } })).notesFor('https://a/b')).toMatchObject({ state: 'error', message: expect.stringContaining('CAIRN_URL') });
    expect(await make(() => Promise.reject(new TypeError('fetch failed'))).notesFor('https://a/b')).toMatchObject({ state: 'error' });
  });
});

async function setup(reply: (url: string) => Response | Promise<Response> = () => Response.json({ notes: [] })) {
  const store = new Store(openDb(':memory:'));
  store.ensureLocalCalendar();
  const cairn = fakeCairn(reply);
  const app = createApp({
    store,
    service: new CalendarService(store, null, 'Europe/Zurich'),
    caldav: null,
    passwordHash: await hashPassword('correct horse battery'),
    secureCookies: false,
    sessionDays: 30,
    suite: { publicUrl: ALFRED, cairnUrl: CAIRN, timezone: 'Europe/Zurich', cairn: new CairnLinks({ url: CAIRN, token: TOKEN, fetch: cairn.fetchFn }) },
  });
  const json = (path: string, method = 'GET', body?: unknown, cookie?: string) =>
    app.request(path, {
      method,
      headers: { 'sec-fetch-site': 'same-origin', ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  const login = await json('/api/login', 'POST', { password: 'correct horse battery' });
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  const admin = (path: string, method = 'GET', body?: unknown) => json(path, method, body, cookie);
  const [cal] = (await (await admin('/api/calendars')).json()) as { id: string }[];
  return { store, json, admin, calendarId: cal.id, calls: cairn.calls };
}

describe('rubrique « Notes liées » d’un événement', () => {
  it('donne le lien de note de réunion, l’adresse de l’événement et les notes de Cairn', async () => {
    const ctx = await setup((url) => Response.json({
      notes: new URL(url).searchParams.get('url')?.startsWith(`${ALFRED}/evenements/`) ? [{ id: 'n1', title: 'Point hebdo', updatedAt: '2026-11-19T13:02:11.000Z' }] : [],
    }));
    const { id } = (await (await ctx.admin('/api/events', 'POST', {
      calendarId: ctx.calendarId, title: 'Point hebdo', start: '2026-11-19T13:00:00.000Z', end: '2026-11-19T14:00:00.000Z', allDay: false, repeat: 'none',
    })).json()) as { id: string };
    expect((await ctx.json(`/api/events/${id}/suite`)).status).toBe(401);

    const res = await ctx.admin(`/api/events/${id}/suite`);
    expect(res.status).toBe(200);
    const info = (await res.json()) as EventSuiteInfo;
    const uid = ctx.store.getEvent(id)!.uid;
    expect(info.eventUrl).toBe(`${ALFRED}${eventPath(uid, null)}`);
    const meeting = new URL(info.meetingUrl);
    expect(meeting.searchParams.get('lien')).toBe(info.eventUrl);
    expect(meeting.searchParams.get('date')).toBe('2026-11-19T14:00:00+01:00');
    expect(info.notes).toEqual({ state: 'ok', notes: [{ id: 'n1', title: 'Point hebdo', updatedAt: '2026-11-19T13:02:11.000Z', url: `${CAIRN}/notes/n1` }] });
    expect(ctx.calls.at(-1)!.auth).toBe(`Bearer ${TOKEN}`);

    // Le lien retour rouvre l'événement.
    const back = await ctx.admin(`/api/events/by-path?path=${encodeURIComponent(new URL(info.eventUrl).pathname)}`);
    expect(back.status).toBe(200);
    expect((await back.json()) as Occurrence).toMatchObject({ eventId: id, title: 'Point hebdo', start: '2026-11-19T13:00:00.000Z' });
    expect((await ctx.admin('/api/events/by-path?path=/evenements/inconnu')).status).toBe(404);
    expect((await ctx.admin('/api/events/404/suite')).status).toBe(404);
  });

  it('donne à chaque occurrence d’une série sa propre adresse', async () => {
    const ctx = await setup();
    const { id } = (await (await ctx.admin('/api/events', 'POST', {
      calendarId: ctx.calendarId, title: 'Cours', start: '2026-11-16T08:00:00.000Z', end: '2026-11-16T09:00:00.000Z', allDay: false, repeat: 'weekly',
    })).json()) as { id: string };
    const occs = (await (await ctx.admin('/api/events?start=2026-11-16T00:00:00Z&end=2026-11-30T00:00:00Z')).json()) as Occurrence[];
    expect(occs).toHaveLength(2);
    const second = occs[1];
    const info = (await (await ctx.admin(`/api/events/${id}/suite?occurrenceId=${encodeURIComponent(second.occurrenceId!)}`)).json()) as EventSuiteInfo;
    expect(info.eventUrl).toMatch(/\/20261123T080000Z$/);
    expect(new URL(info.meetingUrl).searchParams.get('date')).toBe('2026-11-23T09:00:00+01:00');
    const back = (await (await ctx.admin(`/api/events/by-path?path=${encodeURIComponent(new URL(info.eventUrl).pathname)}`)).json()) as Occurrence;
    expect(back).toMatchObject({ eventId: id, occurrenceId: second.occurrenceId, start: '2026-11-23T08:00:00.000Z' });
  });
});
