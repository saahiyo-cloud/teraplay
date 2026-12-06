export function getShareUrl(videoId, origin = typeof window !== 'undefined' ? window.location.origin : '') {
  if (!videoId) return '';
  const base = String(origin || '').replace(/\/$/, '');
  return `${base}/?id=${encodeURIComponent(String(videoId))}`;
}
