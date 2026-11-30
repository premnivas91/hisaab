require('dotenv').config({ path: '/var/www/hisaab/Backend/.env' });
const mongoose = require('mongoose');
(async () => {
  await mongoose.connect(process.env.ATLAS_URI, { dbName: process.env.MONGODB_DATABASE || 'hisaab' });
  const users = mongoose.connection.collection('users');
  const rows = await users.find({}, { projection: { _id: 0, mobile: 0, name: 0, pinHash: 0, firebaseUid: 0 } }).toArray();
  const summary = rows.map((u) => ({
    status: u.status,
    accountType: u.accountType,
    activeMode: u.activeMode,
    adminRole: u.adminRole,
    roles: u.roles,
    hasShopOwner: Array.isArray(u.roles) && u.roles.includes('SHOP_OWNER'),
  }));
  console.log(JSON.stringify({ count: summary.length, summary }));
  await mongoose.disconnect();
})().catch((e) => { console.error(e.name); process.exit(1); });
