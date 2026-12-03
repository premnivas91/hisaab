import { Platform } from 'react-native';

export type HisaabAnalyticsEvent =
  | 'page_view'
  | 'sign_up'
  | 'login'
  | 'generate_lead'
  | 'click_download'
  | 'contact_whatsapp'
  | 'view_pricing';

export type AnalyticsParams = Record<string, string | number | boolean | undefined>;

const BLOCKED_PARAM_KEYS = new Set([
  'phone',
  'mobile',
  'phonenumber',
  'mobilenumber',
  'name',
  'fullname',
  'username',
  'pin',
  'otp',
  'password',
  'token',
  'idtoken',
  'accesstoken',
  'refreshtoken',
  'email',
  'userid',
  'user_id',
  'id',
  'address',
  'secret',
  'auth',
  'code',
]);

let lastTrackedPath: string | null = null;

function isWebWithDom(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && typeof document !== 'undefined';
}

function hasAnalyticsConsent(): boolean {
  if (!isWebWithDom()) return false;
  try {
    const win = window as unknown as Record<string, unknown>;
    if (win.__hisaabConsentDenied === true) return false;
    if (typeof navigator !== 'undefined' && navigator.doNotTrack === '1') return false;
    const stored = window.localStorage?.getItem('hisaab_analytics_consent');
    if (stored === 'denied') return false;
  } catch {
    // Ignore storage access errors in restricted browser contexts.
  }
  return true;
}

function sanitizeParams(params?: AnalyticsParams): Record<string, string | number | boolean> {
  if (!params) return {};
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (BLOCKED_PARAM_KEYS.has(normalizedKey) || BLOCKED_PARAM_KEYS.has(normalizedKey.replace(/_/g, ''))) {
      continue;
    }
    clean[key] = value;
  }
  return clean;
}

function sanitizeUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    for (const key of Array.from(url.searchParams.keys())) {
      const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (BLOCKED_PARAM_KEYS.has(normalized)) {
        url.searchParams.delete(key);
      }
    }
    return url.toString();
  } catch {
    return '';
  }
}

function pushToDataLayer(payload: Record<string, unknown>): void {
  if (!hasAnalyticsConsent()) return;
  try {
    const win = window as unknown as { dataLayer?: Array<Record<string, unknown>> };
    win.dataLayer = win.dataLayer || [];
    win.dataLayer.push(payload);
  } catch {
    // Never let analytics interfere with application functionality.
  }
}

/**
 * Records the initial pathname on mount so GTM's initial page load
 * is not duplicated by the SPA route-change listener.
 */
export function initInitialPagePath(pathname: string): void {
  if (!isWebWithDom()) return;
  if (lastTrackedPath === null) {
    lastTrackedPath = pathname || '/';
  }
}

/**
 * Tracks SPA route transitions without duplicating the initial page load
 * or consecutive renders of the same pathname.
 */
export function trackPageView(pathname: string, title?: string): void {
  if (!isWebWithDom()) return;
  const normalizedPath = pathname || '/';
  if (lastTrackedPath === null) {
    lastTrackedPath = normalizedPath;
    return;
  }
  if (lastTrackedPath === normalizedPath) {
    return;
  }
  lastTrackedPath = normalizedPath;
  pushToDataLayer({
    event: 'page_view',
    page_path: normalizedPath,
    page_title: title || document.title || 'Hisaab',
    page_location: sanitizeUrl(window.location.href),
  });
}

/**
 * Pushes a sanitized custom or recommended GA4 event to GTM's dataLayer.
 */
export function trackEvent(eventName: HisaabAnalyticsEvent, params?: AnalyticsParams): void {
  if (!isWebWithDom()) return;
  pushToDataLayer({
    event: eventName,
    ...sanitizeParams(params),
  });
}
