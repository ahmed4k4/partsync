// TEAM P05 | STEP P05-027 | Review this file, then remove this marker only.
import { apiUrl } from '@/lib/apiBase';
const CONFIG_TTL_MS = 5 * 60 * 1000;
const FAILURE_TTL_MS = 20 * 1000;
const CACHE_KEY = 'nexus:ai:gemini-config:v2';
const CONFIG_TIMEOUT_MS = 5000;
let inFlight = null;
const EMPTY = {
  configured: false,
  model: null,
  fallbackConfigured: false,
  discovered: false,
  checkedAt: 0,
  diagnosis: null,
};
function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const ttl = parsed.configured ? CONFIG_TTL_MS : FAILURE_TTL_MS;
    return Number.isFinite(parsed.checkedAt) && Date.now() - parsed.checkedAt < ttl ? parsed : null;
  } catch {
    return null;
  }
}
function writeCache(config) {
  try {
    if (!config.discovered) {
      localStorage.removeItem(CACHE_KEY);
      return;
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(config));
  } catch {
    // Storage disabled — discovery simply repeats next time.
  }
}
/** Discover whether the deployment can safely serve Gemini requests. */
export async function discoverGeminiConfig(force = false) {
  if (!force) {
    const cached = readCache();
    if (cached) return cached;
    if (inFlight) return inFlight;
  }
  inFlight = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONFIG_TIMEOUT_MS);
    let config = { ...EMPTY, checkedAt: Date.now() };
    try {
      const res = await fetch(apiUrl('/api/ai/config'), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      });
      const payload = await res.json().catch(() => null);
      if (res.ok && payload && (typeof payload.ok === 'boolean' || typeof payload.gemini === 'boolean')) {
        const configured = Boolean(payload.ok ?? payload.gemini);
        config = {
          configured,
          model: payload.model ?? null,
          fallbackConfigured: Boolean(payload.fallbackConfigured),
          discovered: true,
          checkedAt: Date.now(),
          diagnosis: configured
            ? null
            : (payload.hint ??
              payload.reason ??
              payload.error?.message ??
              'The AI service is not configured on this deployment.'),
        };
      } else {
        config = {
          ...EMPTY,
          discovered: true,
          checkedAt: Date.now(),
          diagnosis:
            payload?.hint ??
            payload?.reason ??
            payload?.error?.message ??
            (res.status === 404
              ? 'The AI endpoint is missing (404). Check VITE_API_BASE_URL and the backend API deployment.'
              : `The AI endpoint returned HTTP ${res.status}. Check the partsync backend logs.`),
        };
      }
    } catch (error) {
      config = {
        ...EMPTY,
        discovered: false,
        checkedAt: Date.now(),
        diagnosis:
          error?.name === 'AbortError'
            ? 'The AI configuration check timed out. Retry the connection.'
            : 'The AI endpoint could not be reached. Check the deployment and network connection.',
      };
    } finally {
      clearTimeout(timer);
    }
    writeCache(config);
    return config;
  })();
  try {
    return await inFlight;
  } finally {
    inFlight = null;
  }
}
