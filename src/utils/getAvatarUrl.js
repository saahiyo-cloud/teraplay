const LEGACY_DEFAULT_AVATAR_MARKER = 'photo-1535713875002-d1d0cf377fde';

export function getInkfolkAvatarUrl(seed, style = 'ink', size = 256) {
  const safeStyle = style === 'folk' ? 'folk' : 'ink';
  const safeSeed = encodeURIComponent(String(seed || 'teraplay').slice(0, 128));
  return `https://ink-folk.vercel.app/api/v1/${safeStyle}/svg?seed=${safeSeed}&size=${size}&motion=false`;
}

export function resolveUserAvatar(avatar, seed, style = 'ink', size = 256) {
  if (!avatar || String(avatar).includes(LEGACY_DEFAULT_AVATAR_MARKER)) {
    return getInkfolkAvatarUrl(seed, style, size);
  }
  return avatar;
}

export function getFallbackAvatarDataUri(name = 'U') {
  const clean = String(name || 'U').trim();
  const initial = (clean[0] || 'U').toUpperCase();
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="32" fill="#18191a"/><circle cx="32" cy="32" r="31" fill="none" stroke="#34343a" stroke-width="2"/><text x="32" y="33" dominant-baseline="central" text-anchor="middle" fill="#f7f8f8" font-family="Inter,system-ui,sans-serif" font-size="26" font-weight="600">${initial}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function handleAvatarError(e, name) {
  const img = e?.currentTarget;
  if (!img || img.dataset.avatarFallback === '1') return;
  img.dataset.avatarFallback = '1';
  img.src = getFallbackAvatarDataUri(name);
}
