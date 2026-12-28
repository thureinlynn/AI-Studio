export const APP_VERSION = '1.2.0';

/**
 * Temporary client cache keys that are safe to remove without logging out the user
 * or erasing language, theme, units, onboarding, or cookie preferences.
 */
export const CLEARABLE_CACHE_KEYS = [
  'luukyone_recent_searches_v1',
  'luukyone_partner_recent_searches_v1',
  'luukyone_trips_v2',
  'luukyone_partners_v1',
  'luukyone_deleted_partners_v1',
  'luukyone_partner_ad_rotation_offset',
  'luukyone_search_lead_partners_v1',
  'luukyone_chunk_reload_at',
  'luukyone_recovery_tab',
] as const;

export interface CacheStorageLike {
  keys(): Promise<string[]>;
  delete(cacheName: string): Promise<boolean>;
}

export interface KeyValueStorageLike {
  removeItem(key: string): void;
}

export interface ClearCacheResult {
  clearedLocalKeys: number;
  clearedBrowserCaches: number;
}

/**
 * Clears safe temporary local cache entries and browser Cache Storage buckets
 * while preserving user session, theme, language, and accessibility preferences.
 */
export async function clearAppCache(deps?: {
  localStorage?: KeyValueStorageLike | null;
  caches?: CacheStorageLike | null;
}): Promise<ClearCacheResult> {
  let clearedLocalKeys = 0;
  let clearedBrowserCaches = 0;

  const store =
    deps && 'localStorage' in deps
      ? deps.localStorage
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.localStorage;
            } catch {
              return null;
            }
          })()
        : null;

  if (store) {
    for (const key of CLEARABLE_CACHE_KEYS) {
      try {
        store.removeItem(key);
        clearedLocalKeys += 1;
      } catch {
        // Ignore storage errors (private browsing / restricted context)
      }
    }
  }

  const cacheStorage =
    deps && 'caches' in deps
      ? deps.caches
      : typeof window !== 'undefined' && 'caches' in window
        ? window.caches
        : null;

  if (cacheStorage) {
    try {
      const names = await cacheStorage.keys();
      const results = await Promise.all(names.map((name) => cacheStorage.delete(name)));
      clearedBrowserCaches = results.filter(Boolean).length;
    } catch {
      // Ignore cache storage errors
    }
  }

  return { clearedLocalKeys, clearedBrowserCaches };
}

/**
 * Extracts the primary hashed Vite entry script filename from HTML text
 * (e.g. "/assets/index-Ab12Cd34.js") to detect newly deployed builds.
 */
export function extractEntryScriptPath(html: string): string | null {
  if (!html || typeof html !== 'string') return null;
  const match = html.match(/<script[^>]+type=["']module["'][^>]+src=["']([^"']*\/assets\/index-[^"']+\.js)["']/i);
  if (match && match[1]) return match[1];
  const fallback = html.match(/<script[^>]+src=["']([^"']*\/assets\/index-[^"']+\.js)["']/i);
  return fallback && fallback[1] ? fallback[1] : null;
}

export type VersionCheckStatus = 'up_to_date' | 'update_available' | 'offline';

export interface VersionCheckResult {
  status: VersionCheckStatus;
  currentVersion: string;
  checkedAt: string;
  reason?: 'service_worker' | 'new_bundle' | 'network_error';
}

export async function checkForAppUpdate(deps?: {
  fetchFn?: typeof fetch;
  currentScriptSrc?: string | null;
  checkServiceWorker?: () => Promise<boolean>;
  now?: () => Date;
}): Promise<VersionCheckResult> {
  const checkedAt = (deps?.now ? deps.now() : new Date()).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  // 1. Check Service Worker update if available
  const runSwCheck =
    deps?.checkServiceWorker ??
    (async () => {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        let hasPendingUpdate = false;
        for (const reg of regs) {
          await reg.update().catch(() => {});
          if (reg.waiting || reg.installing) {
            hasPendingUpdate = true;
          }
        }
        return hasPendingUpdate;
      } catch {
        return false;
      }
    });

  const swUpdateFound = await runSwCheck();
  if (swUpdateFound) {
    return {
      status: 'update_available',
      currentVersion: APP_VERSION,
      checkedAt,
      reason: 'service_worker',
    };
  }

  // 2. Compare deployed index HTML entry bundle against the currently running script
  const fetchImpl = deps?.fetchFn ?? (typeof fetch === 'function' ? fetch : undefined);
  if (!fetchImpl) {
    return {
      status: 'offline',
      currentVersion: APP_VERSION,
      checkedAt,
      reason: 'network_error',
    };
  }

  const currentScriptSrc =
    deps && 'currentScriptSrc' in deps
      ? deps.currentScriptSrc
      : typeof document !== 'undefined'
        ? document.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute('src') || null
        : null;

  try {
    const res = await fetchImpl(`/?vc=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'text/html' },
    });
    if (!res.ok) {
      return {
        status: 'offline',
        currentVersion: APP_VERSION,
        checkedAt,
        reason: 'network_error',
      };
    }

    const html = await res.text();
    const latestScriptSrc = extractEntryScriptPath(html);

    if (currentScriptSrc && latestScriptSrc && currentScriptSrc !== latestScriptSrc) {
      return {
        status: 'update_available',
        currentVersion: APP_VERSION,
        checkedAt,
        reason: 'new_bundle',
      };
    }

    return {
      status: 'up_to_date',
      currentVersion: APP_VERSION,
      checkedAt,
    };
  } catch {
    return {
      status: 'offline',
      currentVersion: APP_VERSION,
      checkedAt,
      reason: 'network_error',
    };
  }
}

/**
 * Activates any waiting service worker, clears cache storage, and reloads cleanly.
 */
export async function applyAppUpdateAndReload(): Promise<void> {
  await clearAppCache();
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const reg of regs) {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
      }
    } catch {
      // Proceed to reload even if SW activation fails
    }
  }
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}
