/**
 * @hisaab/config
 * Shared configuration constants and environment utilities.
 */

export const APP_CONFIG = {
  name: 'Hisaab',
  tagline: 'Simple accounts for your store',
  organization: 'Hitasoft Technology Solutions Pvt Ltd',
  defaultApiPort: 3000,
  defaultClientPort: 8081,
} as const;

export const SUPPORTED_ENVIRONMENTS = ['development', 'staging', 'production', 'test'] as const;
export type Environment = (typeof SUPPORTED_ENVIRONMENTS)[number];
