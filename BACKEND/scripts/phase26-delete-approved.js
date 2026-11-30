'use strict';
require('dotenv').config({ path: '/var/www/hisaab/Backend/.env' });
const mongoose = require('mongoose');
const KEEP = '6af84745cb88c8b2d6d1c893';
const oid = (s) => new mongoose.Types.ObjectId(s);
const DELETE = {
  payments: ['6ae84540ce82f910d91d73a1'],
  creditentries: ['6af83bd899258fd50665a7bd','6af83bd899258fd50665a7de'],
  credidentries: ['6afc06ced95fbed06790e875','6afc0771d68bae1cefc12fe9','6afc1186e588f49dcdd23cc2','6afc12174cb455c438032ced','6afc121d8039b430727c0d8f','6afc3281c8c74f4c83ca805d'],
  shopcustomers: ['6af83bd899258fd50665a7bb','6afc121d8039b430727c0d8e','6afc3281c8c74f4c83ca805c'],
  shops: ['6af83bd899258fd50665a7b9','6afb03ef89980dcdf0787646','6afb040c31c6748ac8fb2158','6afb043554ff2ec48008d168','6afb0450891fb00579fae65e','6afb04b8fbf8b8d7ec6ee2ad','6afb04f2538c8d53152bb436','6afbf96b92f86a767a13c7e0','6afbfa0f26da273baaea6f9a','6afc06ced95fbed06790e879','6afc06ced95fbed06790e87a','6afc0771d68bae1cefc12fed','6afc0771d68bae1cefc12fee','6afc0777a38dd35efdcbb578','6afc1186e588f49dcdd23cbd','6afc1186e588f49dcdd23cc0','6afc12164cb455c438032ce8','6afc12174cb455c438032ceb','6afc121d8039b430727c0d93','6afc121d8039b430727c0d94','6afc122c4465fbbe2fc06c99','6afc31b895c31f1440142c67','6afc31e62d46eba41e2afb25','6afc323f42e62d645dd5c6dd','6afc3265ed85f3e60db5c8d1','6afc3280c8c74f4c83ca8058','6afc3281c8c74f4c83ca805b'],
  notifications: ['6afadf27b5b16e33535cfe63','6afadf27b5b16e33535cfe8d','6afadf27b5b16e33535cfec0','6afadf27b5b16e33535cfec7','6afadf27b5b16e33535cfed4','6afc044d7540d1dfd9a9cad5','6afc2c7eb549311ed1a2d4bb','6afc2cb4b549311ed1a2d4d7','6afc37858e0d05ce16be80c5','6afc53d91efad7a9800a422c','6afc53f61efad7a9800a4258'],
  mobiledevices: ['6ae4964e1a26f86df2e9c621','6ae4964e8bfddfbd5a0b4d1f','6afc06ced95fbed06790e871','6afc06ced95fbed06790e876','6afc07520dc411c31bd9e911','6afc0771d68bae1cefc12fea','6afc121d8039b430727c0d90'],
  refreshtokens: ['6afc06ced95fbed06790e872','6afc06ced95fbed06790e877','6afc0771d68bae1cefc12feb','6afc121d8039b430727c0d91'],
  feedbacks: ['6afadf27b5b16e33535cfe61','6afadf27b5b16e33535cfe8b'],
  auditlogs: ['6af83bd899258fd50665a7cd','6af83bd899258fd50665a7e8','6af83bd999258fd50665a7f4','6af83bd899258fd50665a7e3','6af83e9c13674f27007fc673','6af83ea013674f27007fc67d','6af83ea513674f27007fc687','6af83ea813674f27007fc690','6af83eac13674f27007fc699','6af83f3113674f27007fc6af','6af84160cfda024d6a9bf407','6af84503cb88c8b2d6d1c862','6afadf27b5b16e33535cfec2','6afadf27b5b16e33535cfec9','6afadf27b5b16e33535cfed6','6afc070840f55be360594032','6afc070840f55be36059403f','6afc076740f55be360594090','6afc077140f55be3605940b0','6afc077140f55be3605940bd','6afc077140f55be3605940ca','6afc1186b549311ed1a2d15f','6afc1217b549311ed1a2d1e9','6afc1217b549311ed1a2d1f6','6afc121db549311ed1a2d22a','6afc121db549311ed1a2d237','6afc121db549311ed1a2d244','6afc32818e0d05ce16be8042','6afc32818e0d05ce16be804f'],
  users: ['6af83bd899258fd50665a7b7','6af84716cb88c8b2d6d1c881','6af85cf77f4c6e5d63ddac95','6afaddb1176d2601f2a29b77','6afadf27b5b16e33535cfe6f','6afc06ced95fbed06790e86e','6afc121d8039b430727c0d92','6afc1223c564c9f22228047c','6afc1223c564c9f22228047e','6afc1223c564c9f22228047f','6afc1224c564c9f222280481','6afc1224c564c9f222280483','6afc1224c564c9f222280487','6afc1225c564c9f222280488','6afc1225c564c9f22228048a','6afc122c4465fbbe2fc06c98','6afc3280c8c74f4c83ca8056','6afc3280c8c74f4c83ca8057','6afc3281c8c74f4c83ca805a'],
};
const EXPECTED = { payments:1, creditentries:2, credidentries:6, shopcustomers:3, shops:27, notifications:11, mobiledevices:7, refreshtokens:4, feedbacks:2, auditlogs:29, users:19 };
(async () => {
  const planned = Object.values(DELETE).reduce((n, a) => n + a.length, 0);
  if (planned !== 111) throw new Error('planned count ' + planned);
  for (const ids of Object.values(DELETE)) if (ids.includes(KEEP)) throw new Error('keep id in delete list');
  await mongoose.connect(process.env.ATLAS_URI, { dbName: 'hisaab' });
  const db = mongoose.connection.db;
  if (db.databaseName !== 'hisaab') throw new Error('wrong db');
  const names = (await db.listCollections().toArray()).map(c => c.name).filter(n => !n.startsWith('system.'));
  let before = 0;
  for (const n of names) before += await db.collection(n).countDocuments();
  if (before !== 160) throw new Error('live total ' + before + ' expected 160');
  for (const [coll, ids] of Object.entries(DELETE)) {
    const n = await db.collection(coll).countDocuments({ _id: { $in: ids.map(oid) } });
    if (n !== ids.length) throw new Error(coll + ' found ' + n + ' expected ' + ids.length);
  }
  const session = await mongoose.startSession();
  const deleted = {};
  await session.withTransaction(async () => {
    for (const [coll, ids] of Object.entries(DELETE)) {
      const res = await db.collection(coll).deleteMany({ _id: { $in: ids.map(oid) } }, { session });
      deleted[coll] = res.deletedCount;
      if (res.deletedCount !== EXPECTED[coll]) throw new Error(coll + ' deleted ' + res.deletedCount);
    }
  });
  await session.endSession();
  let after = 0;
  const counts = {};
  for (const n of names.sort()) {
    counts[n] = await db.collection(n).countDocuments();
    after += counts[n];
  }
  const admin = await db.collection('users').findOne({ _id: oid(KEEP) }, { projection: { name: 1, status: 1, adminRole: 1, roles: 1 } });
  const userCount = await db.collection('users').countDocuments();
  const superAdmins = await db.collection('users').countDocuments({ adminRole: 'SUPER_ADMIN' });
  const tokens = await db.collection('refreshtokens').countDocuments({ userId: oid(KEEP) });
  const devices = await db.collection('mobiledevices').countDocuments({ userId: oid(KEEP) });
  const audits = await db.collection('auditlogs').countDocuments({ $or: [{ actorId: oid(KEEP) }, { entityId: oid(KEEP) }] });
  const ads = await db.collection('googleadconfigs').countDocuments();
  process.stdout.write(JSON.stringify({
    at: new Date().toISOString(),
    db: db.databaseName,
    before,
    deleted,
    deletedSum: Object.values(deleted).reduce((a, b) => a + b, 0),
    after,
    counts,
    userCount,
    superAdmins,
    admin: admin && { id: String(admin._id), name: admin.name, status: admin.status, adminRole: admin.adminRole, roles: admin.roles },
    tokens, devices, audits, ads,
  }));
  await mongoose.disconnect();
})().catch(e => { console.error('ABORT', e.message); process.exit(1); });
