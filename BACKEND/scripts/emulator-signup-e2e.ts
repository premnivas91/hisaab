/**
 * Local-only end-to-end signup against the Auth emulator and 127.0.0.1 MongoDB.
 * Run only while `npm run emulators:auth` is listening on 127.0.0.1:9099.
 */
process.env.NODE_ENV = 'development';
process.env.DB_MODE = 'local';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/hisaab_local_emulator';
process.env.MONGODB_DATABASE = 'hisaab_local_emulator';
process.env.USE_FIREBASE_AUTH_EMULATOR = 'true';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIREBASE_PROJECT_ID = 'hisaab-local';
process.env.HOST = '127.0.0.1';
process.env.PORT = '3011';

const CUSTOMER_PHONE = '+919100000001';
const RETAILER_PHONE = '+919100000002';

async function emulatorJson(path: string, body?: unknown) {
  const response = await fetch(`http://127.0.0.1:9099${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let parsed: any = {};
  try { parsed = text ? JSON.parse(text) : {}; } catch { parsed = { raw: text.slice(0, 120) }; }
  if (!response.ok) {
    throw new Error(`emulator ${response.status} ${parsed.error?.message || parsed.raw || 'failed'}`);
  }
  return parsed;
}

async function phoneIdToken(phoneNumber: string) {
  const sent = await emulatorJson(
    '/identitytoolkit.googleapis.com/v1/accounts:sendVerificationCode?key=local-emulator',
    { phoneNumber },
  );
  const listed = await emulatorJson('/emulator/v1/projects/hisaab-local/verificationCodes');
  const match = (listed.verificationCodes || []).find((item: { phoneNumber?: string; code?: string }) => item.phoneNumber === phoneNumber);
  if (!match?.code) throw new Error('emulator did not publish a verification code');
  const signed = await emulatorJson(
    '/identitytoolkit.googleapis.com/v1/accounts:signInWithPhoneNumber?key=local-emulator',
    { sessionInfo: sent.sessionInfo, code: match.code },
  );
  if (!signed.idToken) throw new Error('emulator did not return an id token');
  return signed.idToken as string;
}

async function main() {
  const mongoose = (await import('mongoose')).default;
  const request = (await import('supertest')).default;
  const { createApp } = await import('../src/app');
  const { validateEnv } = await import('../src/config/env');
  const { connectDatabase } = await import('../src/config/database');
  const config = validateEnv();
  if (config.useFirebaseAuthEmulator !== true || !config.mongodbUri.includes('127.0.0.1')) {
    throw new Error('unsafe config');
  }
  await connectDatabase(config.mongodbUri, config.mongodbDatabase);
  const db = mongoose.connection.db!;
  await db.dropDatabase();
  const app = createApp(config);

  const customerToken = await phoneIdToken(CUSTOMER_PHONE);
  const bad = await request(app).post('/api/v1/auth/register/verify-otp').send({
    mobileNumber: '+919100000099',
    idToken: customerToken,
  });
  if (bad.status !== 401) throw new Error(`phone mismatch expected 401, got ${bad.status}`);

  const verified = await request(app).post('/api/v1/auth/register/verify-otp').send({
    mobileNumber: CUSTOMER_PHONE,
    idToken: customerToken,
  });
  if (verified.status !== 200) throw new Error(`customer verify ${verified.status} ${verified.body?.error?.code}`);
  const challenge = verified.body.data.registrationChallenge;

  const reused = await request(app).post('/api/v1/auth/register/complete').send({
    registrationChallenge: challenge,
    pin: '135790',
    confirmPin: '135790',
    accountType: 'CUSTOMER',
    fullName: 'Local Customer',
  });
  if (reused.status !== 201) throw new Error(`customer complete ${reused.status} ${reused.body?.error?.code}`);
  const again = await request(app).post('/api/v1/auth/register/complete').send({
    registrationChallenge: challenge,
    pin: '135790',
    confirmPin: '135790',
    accountType: 'CUSTOMER',
    fullName: 'Local Customer',
  });
  if (again.status !== 401 && again.status !== 409) throw new Error(`reuse expected rejection, got ${again.status}`);

  const login = await request(app).post('/api/v1/auth/pin/login').send({
    mobileNumber: CUSTOMER_PHONE,
    pin: '135790',
  });
  if (login.status !== 200 || !login.body.data?.tokens?.accessToken) throw new Error('customer pin login failed');
  const wrong = await request(app).post('/api/v1/auth/pin/login').send({
    mobileNumber: CUSTOMER_PHONE,
    pin: '000000',
  });
  if (wrong.status !== 401) throw new Error('wrong pin was accepted');

  const customerAccess = login.body.data.tokens.accessToken as string;
  const shopAttempt = await request(app).get('/api/v1/shops').set('Authorization', `Bearer ${customerAccess}`);
  if (shopAttempt.status !== 403 && shopAttempt.status !== 401) {
    throw new Error(`customer shop access expected denial, got ${shopAttempt.status}`);
  }

  const retailerToken = await phoneIdToken(RETAILER_PHONE);
  const retailerVerify = await request(app).post('/api/v1/auth/register/verify-otp').send({
    mobileNumber: RETAILER_PHONE,
    idToken: retailerToken,
  });
  if (retailerVerify.status !== 200) throw new Error(`retailer verify ${retailerVerify.status}`);
  const retailerComplete = await request(app).post('/api/v1/auth/register/complete').send({
    registrationChallenge: retailerVerify.body.data.registrationChallenge,
    pin: '246810',
    confirmPin: '246810',
    accountType: 'SHOP_OWNER',
    name: 'Local Retailer',
    shopName: 'Local Test Shop',
    shopCategory: 'Grocery',
    shopAddress: { line1: '1 Market Road', area: 'Main', city: 'Chennai', state: 'Tamil Nadu', pincode: '600001' },
  });
  if (retailerComplete.status !== 201) throw new Error(`retailer complete ${retailerComplete.status} ${retailerComplete.body?.error?.code}`);
  const roles = retailerComplete.body.data.user.roles as string[];
  if (!roles.includes('SHOP_OWNER') || roles.includes('ADMIN')) throw new Error('unexpected retailer roles');
  const retailerLogin = await request(app).post('/api/v1/auth/pin/login').send({
    mobileNumber: RETAILER_PHONE,
    pin: '246810',
  });
  if (retailerLogin.status !== 200) throw new Error('retailer pin login failed');

  const duplicate = await request(app).post('/api/v1/auth/register/verify-otp').send({
    mobileNumber: CUSTOMER_PHONE,
    idToken: customerToken,
  });
  if (duplicate.status !== 409) throw new Error(`duplicate expected 409, got ${duplicate.status}`);

  const users = await db.collection('users').countDocuments();
  console.log(JSON.stringify({
    result: 'PASS',
    host: '127.0.0.1',
    database: 'hisaab_local_emulator',
    users,
    customerLogin: login.status,
    retailerLogin: retailerLogin.status,
    phoneMismatch: bad.status,
    challengeReuse: again.status,
    duplicate: duplicate.status,
    customerShopStatus: shopAttempt.status,
  }));
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('FAIL', err instanceof Error ? err.message : 'error');
  process.exit(1);
});
