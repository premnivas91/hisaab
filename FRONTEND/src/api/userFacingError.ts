const TECHNICAL =
  /https?:\/\/|\/api\/|axios|fetch failed|network request failed|request failed with status|ECONN|ENOTFOUND|ETIMEDOUT|stack|TypeError|SyntaxError/i;

export function isTechnicalMessage(message: string): boolean {
  return TECHNICAL.test(message);
}

export function safeServerMessage(message: string | undefined, fallback: string): string {
  const trimmed = message?.trim();
  if (!trimmed || isTechnicalMessage(trimmed)) return fallback;
  return trimmed;
}

export const NETWORK_TITLE = 'Network connection problem';
export const NETWORK_MESSAGE =
  "We couldn't connect to the server. Please check your internet connection and try again later.";
export const TIMEOUT_MESSAGE = 'Connection timed out. Please try again.';
export const UNAVAILABLE_MESSAGE = 'Service temporarily unavailable. Please try again later.';
export const RATE_LIMIT_MESSAGE = 'Too many attempts. Please wait a moment and try again.';
export const VALIDATION_MESSAGE = 'Please check the information you entered and try again.';
export const UNAUTHORIZED_MESSAGE =
  'The details you entered are incorrect, or this action is not authorized.';

export interface UserFacingApiError {
  code: string;
  message: string;
  title?: string;
}

export function networkFailureError(kind: 'timeout' | 'network'): UserFacingApiError {
  if (kind === 'timeout') {
    return { code: 'TIMEOUT', message: TIMEOUT_MESSAGE, title: 'Connection timed out' };
  }
  return { code: 'NETWORK_ERROR', message: NETWORK_MESSAGE, title: NETWORK_TITLE };
}

export function httpFailureError(
  status: number,
  serverMessage?: string,
  serverCode?: string
): UserFacingApiError {
  if (status === 429 || serverCode === 'RATE_LIMIT_EXCEEDED') {
    return {
      code: serverCode || 'RATE_LIMIT_EXCEEDED',
      message: safeServerMessage(serverMessage, RATE_LIMIT_MESSAGE),
    };
  }
  if (status === 401 || status === 403) {
    return {
      code: serverCode || (status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN'),
      message: safeServerMessage(serverMessage, UNAUTHORIZED_MESSAGE),
    };
  }
  if (status === 400 || status === 422) {
    return {
      code: serverCode || `HTTP_${status}`,
      message: safeServerMessage(serverMessage, VALIDATION_MESSAGE),
    };
  }
  if (status >= 500) {
    return { code: `HTTP_${status}`, message: UNAVAILABLE_MESSAGE, title: 'Service temporarily unavailable' };
  }
  return {
    code: serverCode || `HTTP_${status}`,
    message: safeServerMessage(serverMessage, 'Something went wrong. Please try again.'),
  };
}

export function isRetryableApiCode(code?: string | null): boolean {
  return code === 'NETWORK_ERROR' || code === 'TIMEOUT' || !!code?.startsWith('HTTP_5');
}

export function safeCaughtMessage(err: unknown, fallback: string): string {
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (/aborted|timeout/i.test(message) && !/https?:\/\//i.test(message)) {
    return TIMEOUT_MESSAGE;
  }
  return safeServerMessage(message, fallback);
}
