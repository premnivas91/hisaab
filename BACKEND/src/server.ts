import { envConfig } from './config/env';
import { createApp } from './app';
import { connectDatabase, disconnectDatabase } from './config/database';
import http from 'http';

const app = createApp(envConfig);
const server = http.createServer(app);

async function start() {
  // Connect to MongoDB
  console.log('[Hisaab API] Connecting to database...');
  const connected = await connectDatabase(envConfig.mongodbUri, envConfig.mongodbDatabase);
  if (!connected) {
    if (envConfig.nodeEnv === 'production') {
      console.error('[Hisaab API Fatal] Production startup aborted: Unable to establish MongoDB connection.');
      process.exit(1);
    }
    console.warn('[Hisaab API] Warning: Initial MongoDB connection could not be established. API will report unready.');
  }

  server.listen(envConfig.port, envConfig.host, () => {
    console.log(
      `[Hisaab API] Server listening on http://${envConfig.host}:${envConfig.port} in ${envConfig.nodeEnv} mode`
    );
  });
}

// Graceful shutdown handling
async function handleShutdown(signal: string) {
  console.log(`[Hisaab API] Received ${signal}. Initiating graceful shutdown...`);

  server.close(async () => {
    console.log('[Hisaab API] HTTP server closed cleanly.');
    await disconnectDatabase();
    process.exit(0);
  });

  setTimeout(() => {
    console.error('[Hisaab API] Forced shutdown due to timeout.');
    process.exit(1);
  }, 10000).unref();
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));

start();
