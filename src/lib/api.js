const BACKEND_BASE = (import.meta.env.VITE_BACKEND_URL || '/backend').replace(/\/$/, '');
const TOKEN_KEY = 'teraplay_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(path, { method = 'GET', body, signal, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${BACKEND_BASE}${path}`, {
    method,
    signal,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  register: (payload) => request('/auth/register', { method: 'POST', body: payload, auth: false }),
  login: (payload) => request('/auth/login', { method: 'POST', body: payload, auth: false }),
  me: () => request('/auth/me'),
  config: () => request('/config'),

  getProfile: () => request('/user/profile'),
  putProfile: (body) => request('/user/profile', { method: 'PUT', body }),

  getVideos: () => request('/user/videos'),
  putVideos: (body) => request('/user/videos', { method: 'PUT', body }),

  getHistory: () => request('/user/history'),
  putHistory: (body) => request('/user/history', { method: 'PUT', body }),

  getSettings: () => request('/user/settings'),
  putSettings: (body) => request('/user/settings', { method: 'PUT', body }),

  getProgress: (videoId) => request(`/user/progress/${encodeURIComponent(videoId)}`, { signal: AbortSignal.timeout(15000) }),
  putProgress: (videoId, time) =>
    request(`/user/progress/${encodeURIComponent(videoId)}`, { method: 'PUT', body: { time } }),
  deleteProgress: (videoId) =>
    request(`/user/progress/${encodeURIComponent(videoId)}`, { method: 'DELETE' }),
  clearAllProgress: () => request('/user/progress', { method: 'DELETE' }),

  getDiscover: () => request('/discover/videos'),
  putDiscoverVideo: (id, body) =>
    request(`/discover/videos/${encodeURIComponent(id)}`, { method: 'PUT', body }),
  incrementDiscover: (id) =>
    request(`/discover/videos/${encodeURIComponent(id)}/increment`, { method: 'POST' }),
  getCategories: () => request('/discover/categories'),

  resolveMediaRaw: (url, mode = 'stream', signal) => {
    const token = getToken();
    return fetch(
      `${BACKEND_BASE}/media/resolve?url=${encodeURIComponent(url)}&mode=${encodeURIComponent(mode)}`,
      {
        signal,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      }
    );
  },
  resolveMedia: (url, mode = 'download') =>
    request(`/media/resolve?url=${encodeURIComponent(url)}&mode=${encodeURIComponent(mode)}`, { signal: AbortSignal.timeout(25000) }),

  createShare: (video) => request('/share', { method: 'POST', body: video }),
  getShare: (id, refresh = false) => request(`/share/${encodeURIComponent(id)}${refresh ? '?refresh=1' : ''}`, { auth: false, signal: AbortSignal.timeout(22000) }),

  resolveDownload: (url) =>
    request(`/media/resolve-download?url=${encodeURIComponent(url)}`),
};
