import { matchResolvedFile } from './matchResolvedFile.js';
import express from 'express';
import cors from 'cors';
import {
  createUser,
  authenticate,
  signToken,
  authMiddleware,
  getPublicUser,
} from './auth.js';
import { redis, keys, getJson, setJson } from './redis.js';

const app = express();
const PORT = Number(process.env.PORT || 4010);
const DEFAULT_CATEGORIES = ['Cinema', 'Lo-Fi', 'Animation', 'Nature', 'Tech', 'Tutorials'];
const IS_PROD = process.env.NODE_ENV === 'production';

// Lightweight per-key mutex to prevent read-modify-write races on Redis JSON blobs
const locks = new Map();
async function withLock(key, fn) {
  const prev = locks.get(key) || Promise.resolve();
  let release;
  const next = new Promise((resolve) => { release = resolve; });
  locks.set(key, next);
  try {
    await prev;
    return await fn();
  } finally {
    release();
    if (locks.get(key) === next) locks.delete(key);
  }
}

// Lightweight in-memory rate limiter for auth endpoints
const authBuckets = new Map();
function authRateLimit(req, res, next) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const maxAttempts = 20;
  const entry = authBuckets.get(ip);
  if (!entry || now > entry.resetAt) {
    authBuckets.set(ip, { count: 1, resetAt: now + windowMs });
    return next();
  }
  entry.count += 1;
  if (entry.count > maxAttempts) {
    const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
    res.set('Retry-After', String(retryAfter));
    return res.status(429).json({ error: 'Too many authentication attempts. Please try again later.' });
  }
  return next();
}

const mediaBuckets = new Map();
function mediaRateLimit(req, res, next) {
  const key = req.user?.uid || req.ip || req.socket?.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxRequests = 60;
  const entry = mediaBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    mediaBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return next();
  }
  entry.count += 1;
  if (entry.count > maxRequests) {
    const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
    res.set('Retry-After', String(retryAfter));
    return res.status(429).json({ error: 'Too many media requests. Please slow down.' });
  }
  return next();
}

const allowedOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean)
  : null;
app.use(cors({
  origin: allowedOrigins && allowedOrigins.length > 0 ? allowedOrigins : true,
  credentials: true,
}));
app.use(express.json({ limit: '5mb' }));

app.get('/healthz', async (_req, res) => {
  try {
    const pong = await redis.ping();
    res.json({ status: 'healthy', redis: pong === 'PONG' });
  } catch (err) {
    res.status(503).json({ status: 'unhealthy', error: err.message });
  }
});

app.post('/auth/register', authRateLimit, async (req, res) => {
  try {
    const { email, password, nickname } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email).trim())) {
      return res.status(400).json({ error: 'Please enter a valid email address' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    if (!nickname?.trim()) {
      return res.status(400).json({ error: 'Please enter a nickname' });
    }
    const user = await createUser({
      email,
      password,
      displayName: nickname.trim(),
    });
    const token = signToken(user);
    const profile = await getJson(keys.profile(user.uid));
    res.json({ token, user: { ...user, photoURL: profile?.avatar || null }, profile });
  } catch (err) {
    if (err.code === 'email_in_use') {
      return res.status(409).json({ error: 'This email address is already in use.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/auth/login', authRateLimit, async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password required' });
    }
    const user = await authenticate(email, password);
    const token = signToken(user);
    const profile = await getJson(keys.profile(user.uid));
    res.json({
      token,
      user: { ...user, photoURL: profile?.avatar || null },
      profile,
    });
  } catch (err) {
    if (err.code === 'invalid_credentials') {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/auth/me', authMiddleware, async (req, res) => {
  const user = await getPublicUser(req.user.uid);
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  const profile = await getJson(keys.profile(req.user.uid));
  res.json({ user: { ...user, photoURL: profile?.avatar || null }, profile });
});

app.get('/config', authMiddleware, async (_req, res) => {
  const config = await getJson(keys.config, {
    apibase: process.env.TERABRIDGE_BASE || 'https://ship.biz.id',
  });
  res.json({ apibase: config?.apibase || process.env.TERABRIDGE_BASE || 'https://ship.biz.id' });
});

// Proxy TeraBridge /api/resolve server-side so TERABRIDGE_API_KEY never leaves the backend.
app.get('/media/resolve', authMiddleware, mediaRateLimit, async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const mode = req.query.mode === 'download' ? 'download' : 'stream';
  if (!rawUrl) return res.status(400).json({ error: 'url required' });

  const config = await getJson(keys.config, null);
  const apibase = (config?.apibase || process.env.TERABRIDGE_BASE || 'https://ship.biz.id').replace(/\/$/, '');
  const apiKey = config?.apiKey || process.env.TERABRIDGE_API_KEY || '';
  if (!apiKey) {
    return res.status(500).json({ error: 'Media resolver API key is not configured on the server.' });
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const upstream = await fetch(
      `${apibase}/api/resolve?url=${encodeURIComponent(rawUrl)}&mode=${mode}`,
      {
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        signal: ctrl.signal,
      }
    );
    const retryAfter = upstream.headers.get('retry-after');
    if (retryAfter) res.set('Retry-After', retryAfter);

    const text = await upstream.text();
    res.status(upstream.status);
    try {
      return res.json(JSON.parse(text));
    } catch {
      return res.send(text);
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      return res.status(504).json({ error: 'Upstream resolver timed out.' });
    }
    return res.status(502).json({ error: 'Resolver request failed', detail: String(err?.message || err) });
  } finally {
    clearTimeout(timer);
  }
});

// Resolve TeraBridge /api/download 307 → final CDN URL for <video src>.
// Browsers treat that redirect as CORS-opaque, so the client cannot read Location.
app.get('/media/resolve-download', authMiddleware, mediaRateLimit, async (req, res) => {
  const raw = typeof req.query.url === 'string' ? req.query.url : '';
  if (!raw) return res.status(400).json({ error: 'url required' });
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return res.status(400).json({ error: 'invalid url' });
  }
  const host = parsed.hostname.toLowerCase();
  const allowed =
    host === 'ship.biz.id' ||
    host === 'api.tera-peek.in' ||
    host.endsWith('.tera-peek.in') ||
    (!IS_PROD && (host === 'localhost' || host === '127.0.0.1'));
  if (!allowed) return res.status(400).json({ error: 'host not allowed' });

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    const upstream = await fetch(raw, {
      method: 'GET',
      headers: { Range: 'bytes=0-0', Accept: '*/*' },
      redirect: 'manual',
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const loc = upstream.headers.get('location');
    if (loc && [301, 302, 303, 307, 308].includes(upstream.status)) {
      return res.json({ url: loc, redirected: true });
    }
    return res.json({ url: raw, redirected: false });
  } catch (err) {
    return res.status(502).json({ error: 'resolve failed', detail: String(err?.message || err) });
  }
});

app.get('/user/profile', authMiddleware, async (req, res) => {
  const profile = await getJson(keys.profile(req.user.uid));
  res.json(profile);
});

app.put('/user/profile', authMiddleware, async (req, res) => {
  const current = (await getJson(keys.profile(req.user.uid))) || {};
  const body = req.body || {};
  const updates = {};
  if (typeof body.username === 'string' && body.username.trim()) {
    updates.username = body.username.trim().slice(0, 80);
  }
  if (typeof body.avatar === 'string') {
    updates.avatar = body.avatar.trim().slice(0, 1024);
  }
  const next = { ...current, ...updates, email: current.email || req.user.email };
  await setJson(keys.profile(req.user.uid), next);

  const user = await getJson(keys.user(req.user.uid));
  if (user && next.username) {
    user.displayName = next.username;
    await setJson(keys.user(req.user.uid), user);
  }

  // Keep discover uploader display names in sync
  if (next.username) {
    await withLock(keys.discover, async () => {
      const discover = (await getJson(keys.discover, {})) || {};
      let changed = false;
      for (const [id, video] of Object.entries(discover)) {
        if (video?.uploader?.uid === req.user.uid) {
          discover[id] = {
            ...video,
            uploader: { ...video.uploader, username: next.username, avatar: next.avatar },
          };
          changed = true;
        }
      }
      if (changed) await setJson(keys.discover, discover);
    });
  }

  res.json(next);
});

async function userCollection(req, res, keyFn) {
  const key = keyFn(req.user.uid);
  const data = await getJson(key, null);
  res.json(data);

  // Library videos imported under the old TeraPeek host need re-signing.
  if (keyFn === keys.videos && data) {
    const entries = Array.isArray(data)
      ? data.map((v, i) => [i, v])
      : Object.entries(data);
    const stale = entries
      .filter(([, v]) => v && typeof v === 'object' && needsUrlRefresh(v))
      .slice(0, 5);
    if (stale.length) {
      setImmediate(async () => {
        try {
          await withLock(key, async () => {
            const current = (await getJson(key, null));
            if (!current) return;
            let changed = false;
            for (const [id, video] of stale) {
              const live = Array.isArray(current) ? current[id] : current[id];
              if (!live || !needsUrlRefresh(live)) continue;
              const refreshed = await refreshSignedUrls(live);
              if (refreshed && refreshed !== live) {
                if (Array.isArray(current)) current[id] = refreshed;
                else current[id] = refreshed;
                changed = true;
              }
            }
            if (changed) await setJson(key, current);
          });
        } catch (err) {
          console.warn('[user/videos] background URL refresh failed:', err?.message || err);
        }
      });
    }
  }
}

async function putUserCollection(req, res, keyFn) {
  await setJson(keyFn(req.user.uid), req.body ?? null);
  res.json({ ok: true });
}

app.get('/user/videos', authMiddleware, (req, res) => userCollection(req, res, keys.videos));
app.put('/user/videos', authMiddleware, (req, res) => putUserCollection(req, res, keys.videos));
app.get('/user/history', authMiddleware, (req, res) => userCollection(req, res, keys.history));
app.put('/user/history', authMiddleware, (req, res) => putUserCollection(req, res, keys.history));
app.get('/user/settings', authMiddleware, (req, res) => userCollection(req, res, keys.settings));
app.put('/user/settings', authMiddleware, (req, res) => putUserCollection(req, res, keys.settings));
app.get('/user/progress', authMiddleware, (req, res) => userCollection(req, res, keys.progress));
app.put('/user/progress', authMiddleware, (req, res) => putUserCollection(req, res, keys.progress));

app.get('/user/progress/:videoId', authMiddleware, async (req, res) => {
  const all = (await getJson(keys.progress(req.user.uid), {})) || {};
  res.json({ time: all[req.params.videoId] ?? null });
});

app.put('/user/progress/:videoId', authMiddleware, async (req, res) => {
  const key = keys.progress(req.user.uid);
  await withLock(key, async () => {
    const all = (await getJson(key, {})) || {};
    const time = req.body?.time;
    if (time === null || time === undefined) {
      delete all[req.params.videoId];
    } else {
      all[req.params.videoId] = time;
    }
    await setJson(key, all);
  });
  res.json({ ok: true });
});

app.delete('/user/progress', authMiddleware, async (req, res) => {
  await setJson(keys.progress(req.user.uid), null);
  res.json({ ok: true });
});

app.delete('/user/progress/:videoId', authMiddleware, async (req, res) => {
  const key = keys.progress(req.user.uid);
  await withLock(key, async () => {
    const all = (await getJson(key, {})) || {};
    delete all[req.params.videoId];
    await setJson(key, Object.keys(all).length ? all : null);
  });
  res.json({ ok: true });
});

app.get('/discover/videos', authMiddleware, async (_req, res) => {
  const data = await getJson(keys.discover, {});
  const list = Array.isArray(data) ? data : Object.values(data || {});
  res.json(list.filter((v) => v && v.id));

  // Lazily re-sign dead TeraPeek / expired stream URLs without blocking the response.
  const stale = list.filter((v) => v && needsUrlRefresh(v)).slice(0, 5);
  if (stale.length) {
    setImmediate(async () => {
      try {
        await withLock(keys.discover, async () => {
          const discover = (await getJson(keys.discover, {})) || {};
          let changed = false;
          for (const item of stale) {
            const id = String(item.id);
            const current = discover[id];
            if (!current || !needsUrlRefresh(current)) continue;
            const refreshed = await refreshSignedUrls(current);
            if (refreshed && refreshed !== current) {
              discover[id] = refreshed;
              changed = true;
            }
          }
          if (changed) await setJson(keys.discover, discover);
        });
      } catch (err) {
        console.warn('[discover] background URL refresh failed:', err?.message || err);
      }
    });
  }
});

app.put('/discover/videos/:id', authMiddleware, async (req, res) => {
  const result = await withLock(keys.discover, async () => {
    const discover = (await getJson(keys.discover, {})) || {};
    const id = String(req.params.id);
    const existing = discover[id];
    const incoming = req.body || {};

    if (!existing) {
      if (incoming.uploader?.uid && incoming.uploader.uid !== req.user.uid) {
        return { status: 403, body: { error: 'Forbidden' } };
      }
      discover[id] = {
        ...incoming,
        id,
        uploader: incoming.uploader?.uid ? incoming.uploader : { uid: req.user.uid },
      };
    } else if (!existing.uploader?.uid || existing.uploader.uid !== req.user.uid) {
      return { status: 403, body: { error: 'Forbidden' } };
    } else {
      discover[id] = { ...existing, ...incoming, id, uploader: existing.uploader };
    }

    await setJson(keys.discover, discover);
    return { status: 200, body: discover[id] };
  });
  res.status(result.status).json(result.body);
});

app.post('/discover/videos/:id/increment', authMiddleware, async (req, res) => {
  const result = await withLock(keys.discover, async () => {
    const discover = (await getJson(keys.discover, {})) || {};
    const id = String(req.params.id);
    const video = discover[id];
    if (!video) return { status: 404, body: { error: 'Not found' } };
    video.views = (video.views || 0) + 1;
    video.plays = (video.plays || 0) + 1;
    discover[id] = video;
    await setJson(keys.discover, discover);
    return { status: 200, body: video };
  });
  res.status(result.status).json(result.body);
});

app.get('/discover/categories', authMiddleware, async (_req, res) => {
  let cats = await getJson(keys.categories, null);
  if (!cats || !Array.isArray(cats) || cats.length === 0) {
    cats = DEFAULT_CATEGORIES;
    await setJson(keys.categories, cats);
  }
  res.json(cats);
});

function isSignedUrlExpired(rawUrl) {
  if (!rawUrl) return true;
  try {
    const exp = Number(new URL(rawUrl).searchParams.get('exp'));
    if (!exp) return false;
    return Date.now() / 1000 >= exp - 60;
  } catch {
    return false;
  }
}

function isDeadApiHost(rawUrl) {
  if (!rawUrl) return false;
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return (
      host === 'api.tera-peek.in' ||
      host === 'tera-peek.in' ||
      host.endsWith('.tera-peek.in') ||
      host === '13.233.255.207'
    );
  } catch {
    return false;
  }
}

function needsUrlRefresh(video) {
  if (!video?.originalUrl) return false;
  const urls = [video.videoUrl, video.downloadUrl, video.thumbnail];
  if (urls.some((u) => !u)) return true;
  if (urls.some((u) => isDeadApiHost(u))) return true;
  if (isSignedUrlExpired(video.videoUrl)) return true;
  return false;
}

async function getTerabridgeConfig() {
  const config = await getJson(keys.config, null);
  return {
    apibase: (config?.apibase || process.env.TERABRIDGE_BASE || 'https://ship.biz.id').replace(/\/$/, ''),
    apiKey: config?.apiKey || process.env.TERABRIDGE_API_KEY || '',
  };
}

async function refreshSignedUrls(video) {
  if (!video?.originalUrl) return video;
  const { apibase, apiKey } = await getTerabridgeConfig();
  if (!apiKey) return video;
  try {
    const upstream = await fetch(
      `${apibase}/api/resolve?url=${encodeURIComponent(video.originalUrl)}&mode=stream`,
      { headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) }
    );
    if (!upstream.ok) return video;
    const resolved = await upstream.json();
    if (!Array.isArray(resolved?.files)) return video;
    const match = matchResolvedFile(video, resolved.files);
    if (!match) return null;
    return {
      ...video,
      videoUrl: match.stream_url || video.videoUrl,
      downloadUrl: match.dlink || video.downloadUrl,
      thumbnail: match.thumbnails?.url2 || match.thumbnails?.url1 || video.thumbnail,
      streamReady: match.stream_ready ?? video.streamReady,
    };
  } catch {
    return video;
  }
}

function sanitizeSharedVideo(video) {
  return {
    id: String(video.id),
    title: video.title || 'Shared Video',
    description: video.description || '',
    size: video.size || 'Unknown Size',
    duration: video.duration || '02:00',
    thumbnail: video.thumbnail || null,
    resolution: video.resolution || 'Auto',
    originalUrl: video.originalUrl || null,
    videoUrl: video.videoUrl || null,
    downloadUrl: video.downloadUrl || null,
    category: video.category || 'General',
    path: video.path || '/',
  };
}

app.post('/share', authMiddleware, async (req, res) => {
  const video = req.body;
  if (!video || !video.id) {
    return res.status(400).json({ error: 'Video id is required' });
  }
  const shared = {
    ...sanitizeSharedVideo(video),
    sharedBy: req.user.uid,
    sharedAt: new Date().toISOString(),
  };
  await setJson(keys.share(shared.id), shared);
  res.json(shared);
});

const shareRefreshes = new Map();
app.get('/share/:id', mediaRateLimit, async (req, res) => {
  const id = String(req.params.id);
  let shared = await getJson(keys.share(id), null);
  if (!shared) {
    const discover = (await getJson(keys.discover, {})) || {};
    if (discover[id]) {
      shared = sanitizeSharedVideo(discover[id]);
    }
  }
  if (!shared) {
    return res.status(404).json({ error: 'Shared video not found' });
  }

  // Refresh dead TeraPeek hosts / expired signed URLs server-side when originalUrl exists.
  if (req.query.refresh === '1' || needsUrlRefresh(shared)) {
    let pending = shareRefreshes.get(id);
    if (!pending) {
      pending = refreshSignedUrls(shared).then(async refreshed => {
        if (refreshed && refreshed !== shared) await setJson(keys.share(id), refreshed);
        return refreshed;
      }).finally(() => shareRefreshes.delete(id));
      shareRefreshes.set(id, pending);
    }
    shared = await pending;
    if (!shared) return res.status(410).json({ error: 'This file is no longer available.' });
  }
  res.set('Cache-Control', 'no-store');
  res.json(sanitizeSharedVideo(shared));
});

// Ensure default config exists on boot
async function bootstrapConfig() {
  const existing = await getJson(keys.config, null);
  const envApiKey = process.env.TERABRIDGE_API_KEY || '';
  if (!existing) {
    await setJson(keys.config, {
      apibase: process.env.TERABRIDGE_BASE || 'https://ship.biz.id',
      apiKey: envApiKey,
    });
  } else if (!existing.apiKey && envApiKey) {
    await setJson(keys.config, { ...existing, apiKey: envApiKey });
  }
  if (!existing?.apiKey && !envApiKey) {
    console.warn('[config] TERABRIDGE_API_KEY is not set; /media/resolve will fail until configured.');
  }
}

bootstrapConfig()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`teraplay-api listening on :${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Failed to bootstrap', err);
    process.exit(1);
  });
