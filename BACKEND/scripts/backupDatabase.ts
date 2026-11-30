import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
dotenv.config();

const { MongoClient } = mongoose.mongo;

export async function backupDatabase(uri: string, outputDir: string): Promise<{ timestamp: string; totalDocs: number; collections: Record<string, number> }> {
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 10000,
  });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const targetDir = path.join(outputDir, `hisaab_backup_${timestamp}`);
  fs.mkdirSync(targetDir, { recursive: true });

  const metadata: any = {
    databaseName: 'hisaab',
    timestamp: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    collections: {},
  };

  let totalDocs = 0;
  const collectionCounts: Record<string, number> = {};

  try {
    await client.connect();
    const db = client.db();
    const collections = await db.listCollections().toArray();

    for (const c of collections) {
      const collName = c.name;
      const coll = db.collection(collName);
      const docs = await coll.find({}).toArray();
      const indexes = await coll.indexes();

      metadata.collections[collName] = {
        count: docs.length,
        indexes,
      };

      fs.writeFileSync(
        path.join(targetDir, `${collName}.json`),
        JSON.stringify(docs, null, 2)
      );

      totalDocs += docs.length;
      collectionCounts[collName] = docs.length;
    }

    fs.writeFileSync(
      path.join(targetDir, 'backup-metadata.json'),
      JSON.stringify(metadata, null, 2)
    );

    console.log(`[Backup] Successfully backed up ${collections.length} collections (${totalDocs} documents) to ${targetDir}`);
    return { timestamp, totalDocs, collections: collectionCounts };
  } finally {
    await client.close();
  }
}

if (require.main === module) {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/hisaab';
  const outDir = path.resolve(__dirname, '../../backups');
  backupDatabase(uri, outDir)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[Backup Error]', err.message);
      process.exit(1);
    });
}
