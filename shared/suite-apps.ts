// The PostMelo suite, seen from Alfred: the other apps, for the apps menu next to the logo.
// Each app has its usual address on postmelo.ch; <APP>_URL in .env gives another one, or 'off' hides it.
// SUITE_APPS=off hides the whole menu. Lamio (the team chat) shows only once LAMIO_URL is set.

export type SuiteApp = {
  /** Folder of its picto in public/brand/, from the Postmelo identity kit. */
  slug: string;
  name: string;
  /** What it is for, shown under its name. */
  role: string;
  /** Origin of the app, 'https://stickup.postmelo.ch'. */
  url: string;
};

type AppDef = Omit<SuiteApp, 'url'> & { env: string; url?: string };

const APPS: AppDef[] = [
  { slug: 'lamio', name: 'Lamio', role: 'Messagerie', env: 'LAMIO_URL' },
  { slug: 'tickup', name: 'TickUp', role: 'Gestion de projet', env: 'TICKUP_URL', url: 'https://tickup.postmelo.ch' },
  { slug: 'stickup', name: 'StickUp', role: 'Tableau blanc', env: 'STICKUP_URL', url: 'https://stickup.postmelo.ch' },
  { slug: 'cairn', name: 'Cairn', role: 'Notes et coffre', env: 'CAIRN_URL', url: 'https://cairn.postmelo.ch' },
  { slug: 'metricove', name: 'Metricove', role: 'Réseaux sociaux', env: 'METRICOVE_URL', url: 'https://metricove.postmelo.ch' },
  { slug: 'alfred', name: 'Alfred', role: 'Calendrier et rendez-vous', env: 'ALFRED_URL', url: 'https://alfred.postmelo.ch' },
  { slug: 'orbi', name: 'Orbi', role: 'Suivi et alertes', env: 'ORBI_URL', url: 'https://orbi.postmelo.ch' },
];

const origin = (value: string) => {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
  } catch {
    return null;
  }
};

/** The other apps of the suite, in menu order. `self` is this app's slug, always left out. */
export function suiteApps(env: Record<string, string | undefined>, self: string): SuiteApp[] {
  if (env.SUITE_APPS?.trim().toLowerCase() === 'off') return [];
  const apps: SuiteApp[] = [];
  for (const { env: key, url: fallback, ...app } of APPS) {
    if (app.slug === self) continue;
    const own = env[key]?.trim();
    if (own?.toLowerCase() === 'off') continue;
    const url = own ? origin(own) : fallback ?? null;
    if (url) apps.push({ ...app, url });
  }
  return apps;
}
