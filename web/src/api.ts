import type {
  AllDayPreviewItem,
  Booking, BookingAdminState, BookingHoursRange, BookingSettings, BookingType, BookingTypeInput,
  CalendarInfo, CaldavSaveResult, CaldavSettingsInput, ConnectionsState, ConnectionTest, EditScope, EventInput, Occurrence, PublicSlots,
  PaymentSettingsInput, PaymentSettingsState,
  PushPrefs, PushState, PushTestResult, SmtpSaveResult, SmtpSettingsInput, SyncStatus, VideoAdminState, VideoRoom, VideoRoomInput, VideoSettings,
  LinkInfo, PersonDetail, PersonSummary, EventSuiteInfo,
  ApiToken, ApiTokenCreated, ApiTokenKind,
} from '../../shared/types';
import type { SuiteApp } from '../../shared/suite-apps';

import { ApiError, requestJson } from './http';

export { ApiError };

function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  return requestJson<T>(method, path, body, path === '/api/login' ? undefined : () => window.dispatchEvent(new Event('alfred:logout')));
}

export const api = {
  me: () => request<{ authenticated: boolean; compte?: boolean }>('GET', '/api/me'),
  login: (password: string) => request<{ ok: true }>('POST', '/api/login', { password }),
  logout: () => request<{ ok: true }>('POST', '/api/logout'),
  calendars: () => request<CalendarInfo[]>('GET', '/api/calendars'),
  setCalendarVisible: (id: string, visible: boolean) =>
    request<CalendarInfo>('PATCH', `/api/calendars/${encodeURIComponent(id)}`, { visible }),
  events: (start: Date, end: Date) =>
    request<Occurrence[]>('GET', `/api/events?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`),
  createEvent: (event: EventInput) => request<{ id: string }>('POST', '/api/events', event),
  updateEvent: (id: string, event: EventInput, scope: EditScope, occurrenceId: string | null) =>
    request<{ id: string }>('PUT', `/api/events/${encodeURIComponent(id)}`, { event, scope, occurrenceId }),
  deleteEvent: (id: string, scope: EditScope, occurrenceId: string | null) => {
    const q = new URLSearchParams({ scope });
    if (occurrenceId) q.set('occurrenceId', occurrenceId);
    return request<{ ok: true }>('DELETE', `/api/events/${encodeURIComponent(id)}?${q}`);
  },
  /** Adresse de l'événement, lien « Note de réunion » et notes liées de Cairn. */
  eventSuite: (id: string, occurrenceId: string | null) =>
    request<EventSuiteInfo>('GET', `/api/events/${encodeURIComponent(id)}/suite${occurrenceId ? `?occurrenceId=${encodeURIComponent(occurrenceId)}` : ''}`),
  /** L'occurrence que désigne une adresse /evenements/… (lien retour d'une note Cairn). */
  eventByPath: (path: string) => request<Occurrence>('GET', `/api/events/by-path?path=${encodeURIComponent(path)}`),
  /** Les autres apps de la suite PostMelo, pour le menu à côté du logo. */
  suiteApps: () => request<SuiteApp[]>('GET', '/api/suite/apps'),
  syncStatus: () => request<SyncStatus>('GET', '/api/sync'),
  sync: () => request<SyncStatus>('POST', '/api/sync'),
};

/** Administration de la prise de rendez-vous (session requise). */
export const bookingApi = {
  state: () => request<BookingAdminState>('GET', '/api/booking/settings'),
  saveSettings: (patch: Partial<BookingSettings>) => request<BookingAdminState>('PUT', '/api/booking/settings', patch),
  types: () => request<BookingType[]>('GET', '/api/booking/types'),
  createType: (input: BookingTypeInput) => request<BookingType>('POST', '/api/booking/types', input),
  updateType: (id: string, input: BookingTypeInput) => request<BookingType>('PUT', `/api/booking/types/${encodeURIComponent(id)}`, input),
  deleteType: (id: string) => request<{ ok: true }>('DELETE', `/api/booking/types/${encodeURIComponent(id)}`),
  reorderTypes: (ids: string[]) => request<BookingType[]>('PUT', '/api/booking/types/order', { ids }),
  typeSlots: (id: string, from: string, to: string) =>
    request<PublicSlots>('GET', `/api/booking/types/${encodeURIComponent(id)}/slots?from=${from}&to=${to}`),
  hours: () => request<BookingHoursRange[]>('GET', '/api/booking/hours'),
  saveHours: (hours: BookingHoursRange[]) => request<BookingHoursRange[]>('PUT', '/api/booking/hours', hours),
  calendars: () => request<CalendarInfo[]>('GET', '/api/booking/calendars'),
  allDay: () => request<{ horizonDays: number; items: AllDayPreviewItem[] }>('GET', '/api/booking/all-day'),
  setCalendarBlocks: (id: string, blocksBooking: boolean) =>
    request<CalendarInfo>('PATCH', `/api/booking/calendars/${encodeURIComponent(id)}`, { blocksBooking }),
  bookings: (scope: 'upcoming' | 'past') => request<Booking[]>('GET', `/api/booking/bookings?scope=${scope}&limit=200`),
  cancelBooking: (id: string, notifyClient: boolean, refund = true) =>
    request<Booking>('POST', `/api/booking/bookings/${encodeURIComponent(id)}/cancel`, { notifyClient, refund }),
  refundBooking: (id: string) => request<Booking>('POST', `/api/booking/bookings/${encodeURIComponent(id)}/refund`, {}),
  resendConfirmation: (id: string) => request<Booking>('POST', `/api/booking/bookings/${encodeURIComponent(id)}/resend`, {}),
};

/** Connexions (envoi des e-mails, calendrier iCloud). Aucune réponse ne contient de mot de passe. */
export const connectionsApi = {
  state: () => request<ConnectionsState>('GET', '/api/connections'),
  saveSmtp: (input: SmtpSettingsInput) => request<SmtpSaveResult>('PUT', '/api/connections/smtp', input),
  testSmtp: () => request<SmtpSaveResult & { test: ConnectionTest }>('POST', '/api/connections/smtp/test', {}),
  clearSmtp: () => request<SmtpSaveResult>('DELETE', '/api/connections/smtp'),
  saveCaldav: (input: CaldavSettingsInput) => request<CaldavSaveResult>('PUT', '/api/connections/caldav', input),
  testCaldav: (input: CaldavSettingsInput) => request<CaldavSaveResult>('POST', '/api/connections/caldav/test', input),
  clearCaldav: () => request<CaldavSaveResult>('DELETE', '/api/connections/caldav'),
};

/** Paiement en ligne des acomptes (Stripe). La clé n'est jamais renvoyée. */
export const paymentsApi = {
  state: () => request<PaymentSettingsState>('GET', '/api/payments'),
  save: (input: PaymentSettingsInput) => request<{ state: PaymentSettingsState; test: ConnectionTest | null }>('PUT', '/api/payments', input),
  test: () => request<{ state: PaymentSettingsState; test: ConnectionTest }>('POST', '/api/payments/test', {}),
  clear: () => request<{ state: PaymentSettingsState }>('DELETE', '/api/payments'),
};

/** Visioconférence : réglages et salles (session requise). */
export const videoApi = {
  state: () => request<VideoAdminState>('GET', '/api/video'),
  saveSettings: (patch: Partial<VideoSettings>) => request<VideoAdminState>('PUT', '/api/video/settings', patch),
  createRoom: (input: VideoRoomInput) => request<VideoRoom>('POST', '/api/video/rooms', input),
  personalRoom: (renew = false) => request<VideoRoom>('POST', '/api/video/personal', { renew }),
  endMeeting: (id: string) => request<{ ok: true }>('POST', `/api/video/rooms/${encodeURIComponent(id)}/end`, {}),
  deleteRoom: (id: string) => request<{ ok: true }>('DELETE', `/api/video/rooms/${encodeURIComponent(id)}`),
};

/** Notifications sur les appareils (Web Push, session requise). */
export const pushApi = {
  state: () => request<PushState>('GET', '/api/push'),
  savePrefs: (patch: Partial<PushPrefs>) => request<PushState>('PUT', '/api/push/prefs', patch),
  addDevice: (sub: PushSubscriptionJSON, label: string) => request<PushState>('POST', '/api/push/devices', { endpoint: sub.endpoint, keys: sub.keys, label }),
  removeDevice: (id: string) => request<PushState>('DELETE', `/api/push/devices/${encodeURIComponent(id)}`),
  test: (id?: string) => request<{ results: PushTestResult[]; state: PushState }>('POST', '/api/push/test', id ? { id } : {}),
};

/** Fiches Personnes et liens vers les autres modules (notes Cairn…). */
export type LinkSource = { from: string } | { eventId: string };

export const peopleApi = {
  list: (q = '') => request<PersonSummary[]>('GET', `/api/people${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  get: (id: string) => request<PersonDetail>('GET', `/api/people/${encodeURIComponent(id)}`),
  links: (source: LinkSource) =>
    request<LinkInfo[]>('GET', `/api/links?${'from' in source ? `from=${encodeURIComponent(source.from)}` : `eventId=${encodeURIComponent(source.eventId)}`}`),
  addLink: (source: LinkSource, target: string, title = '') => request<LinkInfo>('POST', '/api/links', { ...source, target, title }),
  removeLink: (id: string) => request<{ ok: true }>('DELETE', `/api/links/${encodeURIComponent(id)}`),
};

/** Jetons de l'API v1 et des flux iCalendar (Réglages > Accès à l'agenda). */
export const tokensApi = {
  list: () => request<ApiToken[]>('GET', '/api/tokens'),
  create: (name: string, kind: ApiTokenKind, calendarId?: string) => request<ApiTokenCreated>('POST', '/api/tokens', { name, kind, calendarId }),
  remove: (id: string) => request<{ ok: true }>('DELETE', `/api/tokens/${encodeURIComponent(id)}`),
};
