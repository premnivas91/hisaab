import * as dotenv from 'dotenv';
dotenv.config();

export interface ApiConfig {
  nodeEnv: 'development' | 'staging' | 'production' | 'test';
  host: string;
  port: number;
  corsOrigins: string[];
  mongodbUri: string;
  mongodbDatabase?: string;
  jwtSecret: string;
  jwtRefreshSecret: string;
  jwtExpiresIn: string; // e.g. '15m'
  jwtRefreshExpiresIn: string; // e.g. '7d'
  smsProvider: 'mock' | 'fast2sms' | 'twilio';
  smsApiKey?: string;
  smsSenderId?: string;
  firebaseProjectId?: string;
  useFirebaseAuthEmulator?: boolean;
  firebaseAuthEmulatorHost?: string;
  firebaseClientEmail?: string;
  firebasePrivateKey?: string;
  firebaseServiceAccountJson?: string;
}

export function validateEnv(): ApiConfig {
  const nodeEnv = (process.env.NODE_ENV || 'development') as ApiConfig['nodeEnv'];
  const host = process.env.HOST || '0.0.0.0';
  const port = parseInt(process.env.PORT || '3000', 10);

  if (isNaN(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid PORT environment variable: ${process.env.PORT}`);
  }

  const rawOrigins = process.env.CORS_ORIGINS || '';
  const corsOrigins = rawOrigins
    ? rawOrigins.split(',').map((o) => o.trim()).filter(Boolean)
    : nodeEnv === 'production'
    ? []
    : ['http://localhost:8081', 'http://localhost:19006', 'http://localhost:3000'];

  if (nodeEnv === 'production' && corsOrigins.length === 0) {
    throw new Error('CORS_ORIGINS must be explicitly configured in production mode');
  }

  // MongoDB URI & Database validation (explicit local vs Atlas selection)
  const dbMode = (process.env.DB_MODE || '').toLowerCase();
  const mongodbDatabase = process.env.MONGODB_DATABASE || 'hisaab';
  let mongodbUri = '';

  if (dbMode === 'atlas') {
    mongodbUri = process.env.ATLAS_URI || '';
    if (!mongodbUri) {
      throw new Error('ATLAS_URI is required when DB_MODE=atlas');
    }
  } else if (dbMode === 'local') {
    if (nodeEnv === 'production') {
      throw new Error('DB_MODE=local is not permitted in production mode');
    }
    mongodbUri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/hisaab_local_test';
  } else {
    mongodbUri = process.env.MONGODB_URI || (nodeEnv === 'production' ? process.env.ATLAS_URI || '' : '');
    if (nodeEnv === 'production' && !mongodbUri) {
      throw new Error('MONGODB_URI or ATLAS_URI is required in production mode');
    }
    if (!mongodbUri) {
      mongodbUri = 'mongodb://127.0.0.1:27017/hisaab_local_test';
    }
  }

  const usesAtlasHost = /mongodb\.net|mongodb\+srv/i.test(mongodbUri);
  if (dbMode !== 'atlas' && usesAtlasHost) {
    throw new Error('Refusing Atlas URI unless DB_MODE=atlas. Local runs must use 127.0.0.1.');
  }
  if (dbMode === 'local' && !/127\.0\.0\.1|localhost/i.test(mongodbUri)) {
    throw new Error('DB_MODE=local requires a localhost MongoDB URI.');
  }

  // JWT configuration & secret security
  const jwtSecret = process.env.JWT_SECRET || (nodeEnv === 'production' ? '' : 'hisaab_dev_jwt_secret_min_32_chars_long');
  const jwtRefreshSecret = process.env.JWT_REFRESH_SECRET || (nodeEnv === 'production' ? '' : 'hisaab_dev_refresh_secret_min_32_chars_long');

  if (nodeEnv === 'production') {
    if (!jwtSecret || jwtSecret.length < 32) {
      throw new Error('JWT_SECRET must be at least 32 characters in production');
    }
    if (!jwtRefreshSecret || jwtRefreshSecret.length < 32) {
      throw new Error('JWT_REFRESH_SECRET must be at least 32 characters in production');
    }
  }

  const jwtExpiresIn = process.env.JWT_EXPIRES_IN || '15m';
  const jwtRefreshExpiresIn = process.env.JWT_REFRESH_EXPIRES_IN || '7d';

  // SMS Provider configuration
  const smsProvider = (process.env.SMS_PROVIDER || 'mock') as ApiConfig['smsProvider'];
  const smsApiKey = process.env.SMS_API_KEY;
  const smsSenderId = process.env.SMS_SENDER_ID;
  const useFirebaseAuthEmulator = process.env.USE_FIREBASE_AUTH_EMULATOR === 'true';
  const firebaseAuthEmulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const firebaseProjectId = process.env.FIREBASE_PROJECT_ID;
  const productionFirebaseProjectId = 'hisaab-54f63';

  if (nodeEnv === 'production' && (useFirebaseAuthEmulator || firebaseAuthEmulatorHost)) {
    throw new Error('Firebase Auth Emulator is not allowed when NODE_ENV=production.');
  }
  if (useFirebaseAuthEmulator) {
    if (dbMode === 'atlas' || usesAtlasHost) {
      throw new Error('Firebase Auth Emulator cannot be combined with DB_MODE=atlas.');
    }
    if (dbMode !== 'local') {
      throw new Error('Firebase Auth Emulator requires DB_MODE=local.');
    }
    if (!firebaseAuthEmulatorHost || !/^127\.0\.0\.1:9099$/.test(firebaseAuthEmulatorHost)) {
      throw new Error('FIREBASE_AUTH_EMULATOR_HOST must be 127.0.0.1:9099 when the emulator flag is enabled.');
    }
    if (firebaseProjectId !== 'hisaab-local') {
      throw new Error('Emulator mode requires FIREBASE_PROJECT_ID=hisaab-local, not the production Firebase project.');
    }
  }
  if (!useFirebaseAuthEmulator && firebaseProjectId === 'hisaab-local' && nodeEnv === 'production') {
    throw new Error('Production cannot use the local Firebase project id.');
  }
  if (firebaseProjectId === productionFirebaseProjectId && useFirebaseAuthEmulator) {
    throw new Error('Refusing to verify the production Firebase project in emulator mode.');
  }
  const firebaseClientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const firebasePrivateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  const firebaseServiceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const firebaseCredentialsProvided = Boolean(
    firebaseServiceAccountJson || (firebaseProjectId && firebaseClientEmail && firebasePrivateKey),
  );

  if (nodeEnv === 'production' && !firebaseCredentialsProvided) {
    throw new Error('Firebase Admin credentials are required in production. Configure FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY.');
  }
  if (firebaseServiceAccountJson) {
    try {
      const serviceAccount = JSON.parse(firebaseServiceAccountJson);
      if (!serviceAccount.project_id || !serviceAccount.client_email || !serviceAccount.private_key) {
        throw new Error('Missing service account fields');
      }
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON must be valid Firebase service account JSON.');
    }
  }

  if (nodeEnv === 'production' && smsProvider === 'mock') {
    console.warn('[Security Warning] Production is running with mock SMS provider. Real SMS will not be dispatched.');
  }

  return {
    nodeEnv,
    host,
    port,
    corsOrigins,
    mongodbUri,
    mongodbDatabase,
    jwtSecret,
    jwtRefreshSecret,
    jwtExpiresIn,
    jwtRefreshExpiresIn,
    smsProvider,
    smsApiKey,
    smsSenderId,
    firebaseProjectId,
    useFirebaseAuthEmulator,
    firebaseAuthEmulatorHost,
    firebaseClientEmail,
    firebasePrivateKey,
    firebaseServiceAccountJson,
  };
}

export const envConfig = validateEnv();
