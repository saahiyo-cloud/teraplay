/**
 * One-shot migration: Firebase Auth + RTDB -> Redis.
 *
 * Requires:
 *   - GOOGLE_APPLICATION_CREDENTIALS or ../scripts/service-account-key.json
 *   - REDIS_URL
 *   - MIGRATE_DEFAULT_PASSWORD (temp password for imported email users)
 *   - VITE_FIREBASE_DATABASE_URL or FIREBASE_DATABASE_URL
 */
import admin from 'firebase-admin';
import { readFileSync, existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { redis, keys, setJson } from './redis.js';
import { upsertMigratedUser } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../..');
const saPath = path.join(root, 'scripts', 'service-account-key.json');

function loadEnvFile() {
  const envPath = path.join(root, '.env');
  if (!existsSync(envPath)) return {};
  return Object.fromEntries(
    readFileSync(envPath, 'utf8')
      .split(/\r?\n/)
      .filter((l) => l && !l.startsWith('#'))
      .map((l) => {
        const i = l.indexOf('=');
        return [l.slice(0, i), l.slice(i + 1).replace(/^["']|["']$/g, '')];
      })
  );
}

const fileEnv = loadEnvFile();
const databaseURL =
  process.env.FIREBASE_DATABASE_URL ||
  process.env.VITE_FIREBASE_DATABASE_URL ||
  fileEnv.VITE_FIREBASE_DATABASE_URL;

const defaultPassword = process.env.MIGRATE_DEFAULT_PASSWORD || 'TeraplayReset1!';

if (!existsSync(saPath)) {
  console.error('Missing service account key at', saPath);
  process.exit(1);
}

admin.initializeApp({
  credential: admin.credential.cert(JSON.parse(readFileSync(saPath, 'utf8'))),
  databaseURL,
});

const db = admin.database();

async function listAllAuthUsers() {
  const users = [];
  let pageToken;
  do {
    const result = await admin.auth().listUsers(1000, pageToken);
    users.push(...result.users);
    pageToken = result.pageToken;
  } while (pageToken);
  return users;
}

async function main() {
  console.log('Migrating Firebase -> Redis...');
  console.log('Default password for imported users:', defaultPassword);

  const authUsers = await listAllAuthUsers();
  console.log(`Auth users: ${authUsers.length}`);

  const rtdbUsersSnap = await db.ref('users').get();
  const rtdbUsers = rtdbUsersSnap.val() || {};

  const report = [];

  for (const fu of authUsers) {
    if (!fu.email) {
      console.warn('Skip user without email:', fu.uid);
      continue;
    }
    // Keep Firebase UID so existing data maps cleanly
    await upsertMigratedUser({
      uid: fu.uid,
      email: fu.email,
      displayName: fu.displayName || fu.email.split('@')[0],
      password: defaultPassword,
    });

    const data = rtdbUsers[fu.uid] || {};
    if (data.profile) await setJson(keys.profile(fu.uid), data.profile);
    else {
      await setJson(keys.profile(fu.uid), {
        username: fu.displayName || fu.email.split('@')[0],
        email: fu.email,
        tier: 'Premium Pro',
        avatar: fu.photoURL || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=150',
        createdAt: new Date().toISOString(),
      });
    }
    if (data.videos) await setJson(keys.videos(fu.uid), data.videos);
    if (data.history) await setJson(keys.history(fu.uid), data.history);
    if (data.settings) await setJson(keys.settings(fu.uid), data.settings);
    if (data.progress) await setJson(keys.progress(fu.uid), data.progress);

    report.push({ email: fu.email, uid: fu.uid });
    console.log('Migrated', fu.email);
  }

  // Also import orphan RTDB users (data without auth) skipped unless email in profile
  for (const [uid, data] of Object.entries(rtdbUsers)) {
    if (report.some((r) => r.uid === uid)) continue;
    const email = data?.profile?.email;
    if (!email) continue;
    await upsertMigratedUser({
      uid,
      email,
      displayName: data.profile?.username || email.split('@')[0],
      password: defaultPassword,
    });
    if (data.profile) await setJson(keys.profile(uid), data.profile);
    if (data.videos) await setJson(keys.videos(uid), data.videos);
    if (data.history) await setJson(keys.history(uid), data.history);
    if (data.settings) await setJson(keys.settings(uid), data.settings);
    if (data.progress) await setJson(keys.progress(uid), data.progress);
    report.push({ email, uid, orphan: true });
    console.log('Migrated orphan', email);
  }

  const discoverSnap = await db.ref('discoverVideos').get();
  const discover = discoverSnap.val();
  if (discover) {
    await setJson(keys.discover, discover);
    console.log('Migrated discoverVideos');
  }

  const catsSnap = await db.ref('categories').get();
  const cats = catsSnap.val();
  if (cats) {
    await setJson(keys.categories, cats);
    console.log('Migrated categories');
  }

  const configSnap = await db.ref('config').get();
  const config = configSnap.val();
  const migratedApiKey = config?.apiKey || process.env.TERABRIDGE_API_KEY || '';
  if (!migratedApiKey) {
    console.warn('[migrate] No TeraBridge API key found in Firebase config or TERABRIDGE_API_KEY; writing empty apiKey.');
  }
  await setJson(keys.config, {
    apibase: config?.apibase || process.env.TERABRIDGE_BASE || 'https://ship.biz.id',
    apiKey: migratedApiKey,
  });
  console.log('Migrated config');

  console.log('\nDone. Imported users must login with password:', defaultPassword);
  console.log(JSON.stringify(report, null, 2));
  await redis.quit();
  process.exit(0);
}

main().catch(async (err) => {
  console.error(err);
  try { await redis.quit(); } catch {}
  process.exit(1);
});
