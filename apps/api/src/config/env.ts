import * as dotenv from 'dotenv';
dotenv.config();

export interface ApiConfig {
  nodeEnv: 'development' | 'staging' | 'production' | 'test';
  host: string;
  port: number;
  corsOrigins: string[];
  mongodbUri: string;
  jwtSecret: string;
  jwtRefreshSecret: string;
  jwtExpiresIn: string; // e.g. '15m'
  jwtRefreshExpiresIn: string; // e.g. '7d'
  smsProvider: 'mock' | 'fast2sms' | 'twilio';
  smsApiKey?: string;
  smsSenderId?: string;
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

  // MongoDB URI validation
  let mongodbUri = process.env.MONGODB_URI || '';
  if (nodeEnv === 'production' && !mongodbUri) {
    throw new Error('MONGODB_URI is required in production mode');
  }
  if (!mongodbUri) {
    mongodbUri = 'mongodb://127.0.0.1:27017/hisaab';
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

  if (nodeEnv === 'production' && smsProvider === 'mock') {
    console.warn('[Security Warning] Production is running with mock SMS provider. Real SMS will not be dispatched.');
  }

  return {
    nodeEnv,
    host,
    port,
    corsOrigins,
    mongodbUri,
    jwtSecret,
    jwtRefreshSecret,
    jwtExpiresIn,
    jwtRefreshExpiresIn,
    smsProvider,
    smsApiKey,
    smsSenderId,
  };
}

export const envConfig = validateEnv();
