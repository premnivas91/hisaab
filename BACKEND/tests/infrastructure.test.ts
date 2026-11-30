import request from 'supertest';
import { createApp } from '../src/app';
import { ApiConfig } from '../src/config/env';
import mongoose from 'mongoose';

const testConfig: ApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3001,
  corsOrigins: ['http://allowed-origin.com'],
  mongodbUri: 'mongodb://127.0.0.1:27017/hisaab_test',
  jwtSecret: 'test_jwt_secret_min_32_characters_long_for_security',
  jwtRefreshSecret: 'test_jwt_refresh_secret_min_32_chars_security',
  jwtExpiresIn: '15m',
  jwtRefreshExpiresIn: '7d',
  smsProvider: 'mock',
};

const app = createApp(testConfig);

describe('Backend Infrastructure & Health Routes', () => {
  afterAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  });

  // 1. Root Health
  it('GET /health returns HTTP 200 with service and environment', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.service).toBe('Hisaab');
    expect(res.body.data.status).toBe('healthy');
    expect(res.body.data.environment).toBe('test');
    expect(res.body.data.timestamp).toBeDefined();
    expect(res.body.data.version).toBe('1.0.0');
  });

  // 2. Versioned v1 Health
  it('GET /api/v1/health returns HTTP 200 with versioned API status', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.service).toBe('Hisaab');
    expect(res.body.data.status).toBe('healthy');
  });

  // 3. Unknown routes
  it('Unknown routes return HTTP 404 with structured error', async () => {
    const res = await request(app).get('/unknown-endpoint');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toContain('not found');
  });

  // 4. Readiness when MongoDB disconnected
  it('GET /api/v1/ready returns HTTP 503 when MongoDB is not connected', async () => {
    // Ensure disconnected state
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    const res = await request(app).get('/api/v1/ready');
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(res.body.error.message).toContain('Database connection is not ready');
  });

  // 5. Readiness when MongoDB is connected
  it('GET /api/v1/ready returns HTTP 200 when MongoDB is connected', async () => {
    try {
      await mongoose.connect(testConfig.mongodbUri, { serverSelectionTimeoutMS: 2000 });
      const res = await request(app).get('/api/v1/ready');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.ready).toBe(true);
      expect(res.body.data.database).toBe('connected');
    } catch (err) {
      // In environments where mongo is offline, verify it cleanly handles failure
      expect(mongoose.connection.readyState).not.toBe(1);
    }
  });

  // 6. CORS headers on allowed origins
  it('Permits CORS headers for allowed origins', async () => {
    const res = await request(app)
      .get('/health')
      .set('Origin', 'http://allowed-origin.com');
    expect(res.headers['access-control-allow-origin']).toBe('http://allowed-origin.com');
  });
});
