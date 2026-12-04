import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';
import { hashPassword } from '../server/password.js';
import { CalendarService } from '../server/service.js';
import { Store } from '../server/store.js';
import { suiteApps } from '../shared/suite-apps.js';

describe('apps de la suite (menu à côté du logo)', () => {
  it('liste les autres apps à leur adresse habituelle, sans Alfred ni Lamio', () => {
    const apps = suiteApps({}, 'alfred');
    expect(apps.map((a) => a.slug)).toEqual(['tickup', 'stickup', 'cairn', 'metricove', 'orbi']);
    expect(apps[1]).toEqual({ slug: 'stickup', name: 'StickUp', role: 'Tableau blanc', url: 'https://stickup.postmelo.ch' });
  });

  it('prend une autre adresse dans <APP>_URL (origine seule) et masque une app réglée sur off', () => {
    const apps = suiteApps({ STICKUP_URL: 'https://tableau.example.ch/boards/', LAMIO_URL: 'https://lamio.example.ch', TICKUP_URL: 'off' }, 'alfred');
    expect(apps.map((a) => a.slug)).toEqual(['lamio', 'stickup', 'cairn', 'metricove', 'orbi']);
    expect(apps[1].url).toBe('https://tableau.example.ch');
  });

  it('laisse de côté une adresse cassée, et SUITE_APPS=off masque tout', () => {
    expect(suiteApps({ CAIRN_URL: 'javascript:alert(1)' }, 'alfred').some((a) => a.slug === 'cairn')).toBe(false);
    expect(suiteApps({ SUITE_APPS: 'off' }, 'alfred')).toEqual([]);
  });

  it('les sert sur /api/suite/apps, après la connexion', async () => {
    const store = new Store(openDb(':memory:'));
    store.ensureLocalCalendar();
    const app = createApp({
      store, service: new CalendarService(store, null, 'Europe/Zurich'), caldav: null,
      passwordHash: await hashPassword('correct horse battery'), secureCookies: false, sessionDays: 30,
      suiteApps: suiteApps({}, 'alfred'),
    });
    const headers = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' };
    expect((await app.request('/api/suite/apps')).status).toBe(401);
    const login = await app.request('/api/login', { method: 'POST', headers, body: JSON.stringify({ password: 'correct horse battery' }) });
    const cookie = login.headers.get('set-cookie')!.split(';')[0];
    const res = await app.request('/api/suite/apps', { headers: { cookie } });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { name: string }[]).map((a) => a.name)).toContain('StickUp');
  });
});
