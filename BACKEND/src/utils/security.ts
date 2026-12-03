import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { envConfig } from '../config/env';
import { UserRole, AccountType, ActiveMode } from '@hisaab/contracts';

export interface TokenPayload {
  userId: string;
  mobile: string;
  roles: UserRole[];
  accountType?: AccountType;
  activeMode?: ActiveMode;
  tokenVersion: number;
}

/**
 * Supported international dialing country codes.
 * Currently defaults to India (+91), while supporting international E.164 formats.
 */
export const SUPPORTED_COUNTRY_CODES = ['+91'] as const;

/**
 * Normalizes phone numbers to standard E.164 (+<country_code><national_number>).
 * Handles international phone formats, country code detection, and national prefixes.
 */
export function normalizePhoneNumber(raw: string, defaultCountryCode = '+91'): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();

  // Handle international '00' dialing prefix conversion to '+'
  let candidate = trimmed;
  if (candidate.startsWith('00')) {
    candidate = `+${candidate.slice(2)}`;
  }

  // Preserve leading '+' if present
  const hasLeadingPlus = candidate.startsWith('+');
  const digits = candidate.replace(/\D/g, '');
  if (!digits) return null;

  if (hasLeadingPlus) {
    const formatted = `+${digits}`;
    // General E.164 format: + followed by 7 to 15 digits
    if (!/^\+[1-9]\d{6,14}$/.test(formatted)) {
      return null;
    }
    // Specific validation for India (+91)
    if (formatted.startsWith('+91')) {
      const national = formatted.slice(3);
      if (national.length === 10 && /^[6-9]\d{9}$/.test(national)) {
        return formatted;
      }
      return null;
    }
    return formatted;
  }

  // No '+' prefix provided: apply country-specific parsing rules
  if (defaultCountryCode === '+91') {
    // Standard 10-digit Indian mobile
    if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
      return `+91${digits}`;
    }
    // 11-digit with leading 0 trunk prefix
    if (digits.length === 11 && digits.startsWith('0') && /^[6-9]\d{9}$/.test(digits.slice(1))) {
      return `+91${digits.slice(1)}`;
    }
    // 12-digit with 91 country code prefix without +
    if (digits.length === 12 && digits.startsWith('91') && /^91[6-9]\d{9}$/.test(digits)) {
      return `+${digits}`;
    }
  }

  return null;
}

/**
 * Normalizes Indian mobile numbers to E.164 (+91XXXXXXXXXX)
 * Backward-compatible wrapper delegating to normalizePhoneNumber.
 */
export function normalizeIndianMobile(raw: string): string | null {
  return normalizePhoneNumber(raw, '+91');
}

/**
 * Formats a normalized E.164 phone number into a readable display string
 * e.g. "+919876543210" -> "+91 98765 43210"
 */
export function formatDisplayPhone(normalized: string): string {
  if (!normalized || typeof normalized !== 'string') return '';
  if (normalized.startsWith('+91') && normalized.length === 13) {
    return `+91 ${normalized.slice(3, 8)} ${normalized.slice(8)}`;
  }
  return normalized;
}

/**
 * SHA-256 hash utility for OTP and refresh token storage
 */
export function hashString(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/**
 * Generates cryptographically secure 6-digit numeric OTP
 */
export function generateSecureOtp(): string {
  const buf = crypto.randomBytes(4);
  const num = buf.readUInt32BE(0) % 900000 + 100000;
  return num.toString();
}

/**
 * Constant-time string equality check to prevent timing attacks
 */
export function constantTimeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

/**
 * Generates short-lived Access JWT with strict issuer, audience, and HS256 algorithm
 */
export function signAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, envConfig.jwtSecret, {
    expiresIn: envConfig.jwtExpiresIn as any,
    issuer: 'hisaab-api',
    audience: 'hisaab-client',
    algorithm: 'HS256',
  });
}

/**
 * Verifies and decodes Access JWT with strict issuer, audience, and algorithm validation
 */
export function verifyAccessToken(token: string): TokenPayload | null {
  try {
    return jwt.verify(token, envConfig.jwtSecret, {
      issuer: 'hisaab-api',
      audience: 'hisaab-client',
      algorithms: ['HS256'],
    }) as TokenPayload;
  } catch {
    return null;
  }
}

/**
 * Generates cryptographically random refresh token
 */
export function generateRefreshTokenString(): string {
  return crypto.randomBytes(40).toString('hex');
}
