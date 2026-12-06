import Redis from 'ioredis';

const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379/1';

export const redis = new Redis(redisUrl, {
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
});

redis.on('error', (err) => {
  console.error('[redis]', err.message);
});

export const keys = {
  email: (email) => `tp:email:${email.toLowerCase()}`,
  user: (uid) => `tp:user:${uid}`,
  profile: (uid) => `tp:user:${uid}:profile`,
  videos: (uid) => `tp:user:${uid}:videos`,
  history: (uid) => `tp:user:${uid}:history`,
  settings: (uid) => `tp:user:${uid}:settings`,
  progress: (uid) => `tp:user:${uid}:progress`,
  discover: 'tp:discover:videos',
  categories: 'tp:discover:categories',
  config: 'tp:config',
  share: (id) => `tp:share:${id}`,
};

export async function getJson(key, fallback = null) {
  const raw = await redis.get(key);
  if (raw == null) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function setJson(key, value) {
  if (value === null || value === undefined) {
    await redis.del(key);
    return;
  }
  await redis.set(key, JSON.stringify(value));
}
