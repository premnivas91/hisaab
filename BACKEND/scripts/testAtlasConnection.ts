import mongoose from 'mongoose';
import dns from 'dns/promises';
import dotenv from 'dotenv';
dotenv.config();

const { MongoClient } = mongoose.mongo;

function maskMongoUri(uri: string): string {
  if (!uri) return '<EMPTY>';
  return uri.replace(/\/\/[^:]+:[^@]+@/, '//***:***@');
}

export interface AtlasDiagnosticResult {
  clusterHost: string;
  dnsResolution: 'PASS' | 'FAIL';
  tlsHandshake: 'PASS' | 'FAIL';
  authenticated: 'PASS' | 'FAIL';
  user: string;
  roles: string[];
  databaseAccess: 'PASS' | 'FAIL';
  databaseName: string;
  pingMs: number;
  message: string;
}

export async function testAtlasConnection(uri?: string): Promise<AtlasDiagnosticResult> {
  const targetUri = uri || process.env.TARGET_MONGODB_URI || process.env.MONGODB_URI;

  if (!targetUri) {
    throw new Error('No MongoDB URI provided. Set TARGET_MONGODB_URI or MONGODB_URI.');
  }

  console.log('================================================================');
  console.log('          HISAAB — ATLAS READ-ONLY CONNECTIVITY TEST            ');
  console.log('================================================================');
  console.log(`Target URI: ${maskMongoUri(targetUri)}`);
  console.log('Mode      : Strict Read-Only (Zero writes, zero modifications)\n');

  // Step 1: Parse hostname from URI
  let host = 'hisaab.jej9sx4.mongodb.net';
  try {
    const match = targetUri.match(/@([^/?]+)/);
    if (match) host = match[1];
  } catch {}

  const result: AtlasDiagnosticResult = {
    clusterHost: host,
    dnsResolution: 'FAIL',
    tlsHandshake: 'FAIL',
    authenticated: 'FAIL',
    user: 'unknown',
    roles: [],
    databaseAccess: 'FAIL',
    databaseName: process.env.MONGODB_DATABASE || 'hisaab',
    pingMs: -1,
    message: '',
  };

  // Step 2: DNS Resolution Check
  try {
    console.log(`[1/4] Checking DNS SRV records for ${host}...`);
    if (targetUri.startsWith('mongodb+srv://')) {
      const srvRecords = await dns.resolveSrv(`_mongodb._tcp.${host}`);
      console.log(`      Found ${srvRecords.length} shard targets in SRV.`);
    }
    result.dnsResolution = 'PASS';
  } catch (err: any) {
    console.error(`      DNS resolution failed: ${err.message}`);
    result.message = `DNS failure: ${err.message}`;
    return result;
  }

  // Step 3: TLS & Client Connection
  console.log('[2/4] Initializing TLS connection to cluster...');
  const client = new MongoClient(targetUri, {
    serverSelectionTimeoutMS: 10000,
    connectTimeoutMS: 15000,
  });

  try {
    const startPing = Date.now();
    await client.connect();
    result.tlsHandshake = 'PASS';
    console.log('      TLS connection established.');

    // Step 4: Authentication Check (ping command)
    console.log('[3/4] Testing authentication credentials...');
    const adminDb = client.db('admin');
    await adminDb.command({ ping: 1 });
    result.pingMs = Date.now() - startPing;
    result.authenticated = 'PASS';
    console.log(`      Authentication successful (Ping: ${result.pingMs}ms).`);

    // Check user & roles via connectionStatus
    try {
      const statusRes = await adminDb.command({ connectionStatus: 1 });
      const authUsers = statusRes.authInfo?.authenticatedUsers || [];
      if (authUsers.length > 0) {
        result.user = authUsers[0].user;
      }
      const authRoles = statusRes.authInfo?.authenticatedUserRoles || [];
      result.roles = authRoles.map((r: any) => `${r.role}@${r.db}`);
      console.log(`      Authenticated User: ${result.user}`);
      console.log(`      Assigned Roles    : ${result.roles.join(', ') || 'default'}`);
    } catch {}

    // Step 5: Database Read Access Check (listCollections)
    console.log(`[4/4] Verifying read access to target database: ${result.databaseName}...`);
    const targetDb = client.db(result.databaseName);
    const collections = await targetDb.listCollections().toArray();
    result.databaseAccess = 'PASS';
    console.log(`      Read access verified. Existing collections: ${collections.length}`);

    result.message = 'Atlas connectivity, authentication, and read permissions fully verified.';
  } catch (err: any) {
    console.error(`      Connection/Auth error: ${err.message}`);
    result.message = err.message;
  } finally {
    await client.close();
    console.log('\n[Disconnect] Diagnostic connection closed cleanly.');
  }

  return result;
}

if (require.main === module) {
  testAtlasConnection()
    .then((res) => {
      console.log('\n================================================================');
      console.log('                     DIAGNOSTIC SUMMARY                         ');
      console.log('================================================================');
      console.log(`Cluster Host    : ${res.clusterHost}`);
      console.log(`DNS Resolution  : ${res.dnsResolution}`);
      console.log(`TLS Handshake   : ${res.tlsHandshake}`);
      console.log(`Authentication  : ${res.authenticated}`);
      console.log(`User            : ${res.user}`);
      console.log(`Roles           : ${res.roles.join(', ') || 'N/A'}`);
      console.log(`Database Access : ${res.databaseAccess} (${res.databaseName})`);
      console.log(`Ping Latency    : ${res.pingMs}ms`);
      console.log(`Status Message  : ${res.message}`);
      console.log('================================================================\n');

      if (res.databaseAccess === 'PASS') {
        process.exit(0);
      } else {
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error('\n[FATAL ERROR]', err.message);
      process.exit(1);
    });
}
