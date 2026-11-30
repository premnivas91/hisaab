import { normalizePhoneNumber } from '../utils/security';

export function validatePin(value: unknown): value is string {
  return typeof value === 'string' && /^\d{6}$/.test(value);
}

export function validatePinLoginInput(body: unknown): { mobile: string; pin: string } | null {
  if (!body || typeof body !== 'object') return null;
  const input = body as Record<string, unknown>;
  if (!validatePin(input.pin)) return null;
  const rawMobile = typeof input.mobileNumber === 'string' ? input.mobileNumber : (typeof input.mobile === 'string' ? input.mobile : null);
  if (!rawMobile) return null;
  const mobile = normalizePhoneNumber(rawMobile);
  return mobile ? { mobile, pin: input.pin } : null;
}
