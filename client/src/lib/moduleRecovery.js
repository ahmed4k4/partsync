// TEAM P03 | STEP P03-054 | Review this file, then remove this marker only.
const RECOVERY_KEY = 'partsync:module-recovery-at';
const RECOVERY_WINDOW_MS = 30 * 1000;
const RECOVERY_QUERY_KEY = '__partsync_chunk_recovery';

// Keep a URL marker as a last resort when browser storage is blocked (private
// browsing / strict privacy settings). It survives the navigation and prevents
// an infinite reload loop even when sessionStorage cannot be read or written.
const recoveryMarkerPresent =
  typeof window !== 'undefined' &&
  (() => {
    try {
      return new URL(window.location.href).searchParams.has(RECOVERY_QUERY_KEY);
    } catch {
      return false;
    }
  })();

export function isModuleLoadError(error) {
  const message = String(error?.message ?? error ?? '');
  return /failed to fetch dynamically imported module|importing a module script failed|unable to preload css|chunkloaderror|loading chunk \d+ failed|error loading dynamically imported module|failed to load module script|expected a javascript-or-wasm module script|module script.*mime type/i.test(
    message,
  );
}

/**
 * Refresh the HTML shell once when a deployment left the browser with obsolete
 * hashed chunks. Call only after normal per-chunk retries have failed.
 */
export function recoverFromModuleLoadError(error) {
  if (!isModuleLoadError(error) || typeof window === 'undefined' || recoveryMarkerPresent) return false;

  const now = Date.now();
  let storageAvailable = false;
  try {
    const routeKey = `${RECOVERY_KEY}:${window.location.pathname}`;
    const previous = Number(window.sessionStorage.getItem(routeKey) ?? 0);
    if (previous && now - previous < RECOVERY_WINDOW_MS) return false;
    window.sessionStorage.setItem(`${RECOVERY_KEY}:${window.location.pathname}`, String(now));
    storageAvailable = true;
  } catch {
    // The URL marker below is the fallback guard when sessionStorage is denied.
  }

  try {
    const next = new URL(window.location.href);
    if (!storageAvailable) next.searchParams.set(RECOVERY_QUERY_KEY, String(now));
    // A query change bypasses stale intermediary HTML caches when storage is
    // unavailable; with storage, a regular reload is sufficient and preserves
    // the exact shared URL.
    if (storageAvailable) window.location.reload();
    else window.location.replace(next.toString());
    return true;
  } catch {
    return false;
  }
}

/** Remove the fallback URL marker from the address bar after guarding in memory. */
export function clearRecoveryUrlMarker() {
  if (!recoveryMarkerPresent || typeof window === 'undefined') return;
  try {
    const next = new URL(window.location.href);
    next.searchParams.delete(RECOVERY_QUERY_KEY);
    window.history.replaceState(window.history.state, '', `${next.pathname}${next.search}${next.hash}`);
  } catch {
    // A failed cosmetic URL cleanup must not affect application startup.
  }
}
