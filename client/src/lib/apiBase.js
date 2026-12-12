// TEAM P03 | STEP P03-045 | Review this file, then remove this marker only.
const configuredBase = (import.meta.env.VITE_API_BASE_URL ?? '').trim();
const API_BASE = configuredBase.replace(/\/+$/, '');

/** Build a backend URL. Empty VITE_API_BASE_URL keeps same-origin `/api` routing. */
export function apiUrl(path) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${normalizedPath}`;
}

