import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { nanoid } from 'nanoid';
import { redis, keys, getJson, setJson } from './redis.js';

const INSECURE_SECRETS = new Set([
  'change-me-in-production',
  'teraplay-change-me-please',
]);
const rawJwtSecret = process.env.JWT_SECRET;
if (process.env.NODE_ENV === 'production' && (!rawJwtSecret || INSECURE_SECRETS.has(rawJwtSecret))) {
  throw new Error('JWT_SECRET must be set to a strong secret in production.');
}
if (!rawJwtSecret || INSECURE_SECRETS.has(rawJwtSecret)) {
  console.warn('[auth] Using default insecure JWT_SECRET; set JWT_SECRET in production.');
}
const JWT_SECRET = rawJwtSecret || 'change-me-in-production';
const JWT_TTL = process.env.JWT_TTL || '30d';

export function signToken(user) {
  return jwt.sign(
    { uid: user.uid, email: user.email },
    JWT_SECRET,
    { expiresIn: JWT_TTL }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

export async function createUser({ email, password, displayName }) {
  const normalized = email.trim().toLowerCase();
  const existing = await redis.get(keys.email(normalized));
  if (existing) {
    const err = new Error('Email already in use');
    err.code = 'email_in_use';
    throw err;
  }

  const uid = nanoid(20);
  const passwordHash = await bcrypt.hash(password, 10);
  const user = {
    uid,
    email: normalized,
    passwordHash,
    displayName: displayName || normalized.split('@')[0],
    createdAt: new Date().toISOString(),
  };

  const profile = {
    username: user.displayName,
    email: normalized,
    tier: 'Premium Pro',
    avatar: `https://ink-folk.vercel.app/api/v1/ink/svg?seed=${encodeURIComponent(uid)}&size=256&motion=false`,
    createdAt: user.createdAt,
  };

  const pipe = redis.pipeline();
  pipe.set(keys.email(normalized), uid);
  pipe.set(keys.user(uid), JSON.stringify(user));
  pipe.set(keys.profile(uid), JSON.stringify(profile));
  await pipe.exec();

  return { uid, email: normalized, displayName: user.displayName };
}

export async function authenticate(email, password) {
  const normalized = email.trim().toLowerCase();
  const uid = await redis.get(keys.email(normalized));
  if (!uid) {
    const err = new Error('Invalid email or password');
    err.code = 'invalid_credentials';
    throw err;
  }
  const user = await getJson(keys.user(uid));
  if (!user?.passwordHash) {
    const err = new Error('Invalid email or password');
    err.code = 'invalid_credentials';
    throw err;
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    const err = new Error('Invalid email or password');
    err.code = 'invalid_credentials';
    throw err;
  }
  return { uid: user.uid, email: user.email, displayName: user.displayName };
}

export async function getPublicUser(uid) {
  const user = await getJson(keys.user(uid));
  if (!user) return null;
  return { uid: user.uid, email: user.email, displayName: user.displayName };
}

export function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  try {
    const payload = verifyToken(token);
    req.user = payload;
    next();
  } catch {
    return res.status(401).json({ error: 'Unauthorized' });
  }
}

export async function upsertMigratedUser({ uid, email, displayName, password }) {
  const normalized = email.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 10);
  const user = {
    uid,
    email: normalized,
    passwordHash,
    displayName: displayName || normalized.split('@')[0],
    createdAt: new Date().toISOString(),
    migratedFromFirebase: true,
  };
  await setJson(keys.user(uid), user);
  await redis.set(keys.email(normalized), uid);
  return user;
}
