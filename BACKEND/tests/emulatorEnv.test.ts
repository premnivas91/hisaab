import { validateEnv } from '../src/config/env';

const KEYS = [
  'NODE_ENV',
  'DB_MODE',
  'MONGODB_URI',
  'USE_FIREBASE_AUTH_EMULATOR',
  'FIREBASE_AUTH_EMULATOR_HOST',
  'FIREBASE_PROJECT_ID',
  'ATLAS_URI',
  'JWT_SECRET',
  'JWT_REFRESH_SECRET',
  'CORS_ORIGINS',
  'FIREBASE_SERVICE_ACCOUNT_JSON',
] as const;

function withEnv(values: Record<string, string | undefined>, run: () => void) {
  const previous = new Map<string, string | undefined>();
  for (const key of KEYS) previous.set(key, process.env[key]);
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    run();
  } finally {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const localBase = {
  NODE_ENV: 'development',
  DB_MODE: 'local',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/hisaab_local_test',
  USE_FIREBASE_AUTH_EMULATOR: undefined,
  FIREBASE_AUTH_EMULATOR_HOST: undefined,
  FIREBASE_PROJECT_ID: undefined,
  ATLAS_URI: undefined,
};

describe('Firebase Auth Emulator environment guards', () => {
  it('allows local emulator mode only with the local project and loopback host', () => {
    withEnv({
      ...localBase,
      USE_FIREBASE_AUTH_EMULATOR: 'true',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      FIREBASE_PROJECT_ID: 'hisaab-local',
    }, () => {
      const config = validateEnv();
      expect(config.useFirebaseAuthEmulator).toBe(true);
      expect(config.firebaseProjectId).toBe('hisaab-local');
      expect(config.mongodbUri).toContain('127.0.0.1');
    });
  });

  it('refuses the emulator when NODE_ENV=production', () => {
    withEnv({
      ...localBase,
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://hisaab.hitasoft.com',
      DB_MODE: 'atlas',
      USE_FIREBASE_AUTH_EMULATOR: 'true',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      FIREBASE_PROJECT_ID: 'hisaab-local',
      ATLAS_URI: 'mongodb://127.0.0.1:27017/not-used',
      JWT_SECRET: 'x'.repeat(32),
      JWT_REFRESH_SECRET: 'y'.repeat(32),
    } as Record<string, string>, () => {
      expect(() => validateEnv()).toThrow(/not allowed when NODE_ENV=production/);
    });
  });

  it('refuses emulator mode with DB_MODE=atlas', () => {
    withEnv({
      ...localBase,
      DB_MODE: 'atlas',
      USE_FIREBASE_AUTH_EMULATOR: 'true',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      FIREBASE_PROJECT_ID: 'hisaab-local',
      ATLAS_URI: 'mongodb+srv://example.mongodb.net/hisaab',
    }, () => {
      expect(() => validateEnv()).toThrow(/cannot be combined with DB_MODE=atlas/);
    });
  });

  it('refuses the production Firebase project id in emulator mode', () => {
    withEnv({
      ...localBase,
      USE_FIREBASE_AUTH_EMULATOR: 'true',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      FIREBASE_PROJECT_ID: 'hisaab-54f63',
    }, () => {
      expect(() => validateEnv()).toThrow(/hisaab-local/);
    });
  });
});
