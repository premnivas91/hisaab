/**
 * Indian mobile entry for authentication screens.
 * The field stores the 10-digit national number only.
 * Country code (+91 / 91) is stripped here so it is never submitted as part of those 10 digits.
 * Callers still pass the national number through the existing normalizePhoneNumber helper.
 */

export const INDIAN_MOBILE_INCOMPLETE = 'Enter a valid 10-digit mobile number.';
export const INDIAN_MOBILE_INVALID_START =
  'Indian mobile numbers must start with 6, 7, 8 or 9.';
export const INDIAN_MOBILE_EXTRA = 'Mobile number must contain only 10 digits.';

const NATIONAL = /^[6-9]\d{9}$/;

export type IndianMobileFeedback =
  | { tone: 'none' }
  | { tone: 'error'; message: string }
  | { tone: 'valid' };

export interface IndianMobileEdit {
  /** Digits to keep in the input (never more than 10, country code removed). */
  value: string;
  /** True when the edit tried to add an 11th national digit. */
  rejectedExtra: boolean;
}

/**
 * Normalize a keystroke or paste into at most 10 national digits.
 * +91 / 0091 / a 12-digit 91-prefix is removed. A typed 11th digit is dropped.
 * A 10-digit number that itself starts with 91 is left intact.
 */
export function applyIndianMobileEdit(raw: string): IndianMobileEdit {
  const compact = raw.trim();
  let digits = compact.replace(/\D/g, '');
  const hadPlus = compact.startsWith('+') || compact.startsWith('00');

  if (hadPlus) {
    if (digits.startsWith('0091')) digits = digits.slice(4);
    else if (digits.startsWith('91')) digits = digits.slice(2);
    else digits = digits.replace(/^0+/, '');
  } else if (digits.length >= 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  return {
    value: digits.slice(0, 10),
    rejectedExtra: digits.length > 10,
  };
}

export function isValidIndianMobile(nationalDigits: string): boolean {
  return NATIONAL.test(nationalDigits);
}

/**
 * Feedback after the mobile field loses focus.
 * `validated` stays false until blur, so the hint is silent while the user is still typing.
 * After blur, each edit is checked again and a valid number clears the warning.
 */
export function indianMobileFeedback(
  nationalDigits: string,
  options: { interacted: boolean; rejectedExtra: boolean },
): IndianMobileFeedback {
  if (!options.interacted) return { tone: 'none' };
  if (options.rejectedExtra) return { tone: 'error', message: INDIAN_MOBILE_EXTRA };
  if (!nationalDigits) return { tone: 'error', message: INDIAN_MOBILE_INCOMPLETE };
  if (!/^[6-9]/.test(nationalDigits)) return { tone: 'error', message: INDIAN_MOBILE_INVALID_START };
  if (nationalDigits.length < 10) return { tone: 'error', message: INDIAN_MOBILE_INCOMPLETE };
  if (isValidIndianMobile(nationalDigits)) return { tone: 'valid' };
  return { tone: 'error', message: INDIAN_MOBILE_INVALID_START };
}

/** Phone-entry continue / send-OTP actions. Unrelated controls stay independent. */
export function isPhoneContinueEnabled(nationalDigits: string, loading = false): boolean {
  return !loading && isValidIndianMobile(nationalDigits);
}

/** PIN login. PIN and lockout rules are unchanged. */
export function isLoginSubmitEnabled(input: {
  nationalDigits: string;
  pin: string;
  loading?: boolean;
  lockoutSeconds?: number;
}): boolean {
  return (
    !input.loading &&
    (input.lockoutSeconds ?? 0) === 0 &&
    isValidIndianMobile(input.nationalDigits) &&
    /^\d{6}$/.test(input.pin)
  );
}
