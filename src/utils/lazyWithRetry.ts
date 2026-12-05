import React, { lazy } from 'react';

const DYNAMIC_IMPORT_ERROR_PATTERNS = [
  'failed to fetch dynamically imported module',
  'error loading dynamically imported module',
  'importing a module script failed',
  'loading chunk',
  'loading css chunk',
  'unable to preload css',
];

const CHUNK_RELOAD_STORAGE_KEY = 'luukyone_chunk_reload_at';
export const RECOVERY_TAB_STORAGE_KEY = 'luukyone_recovery_tab';
const DEFAULT_RELOAD_COOLDOWN_MS = 15_000;
const DEFAULT_RETRY_DELAYS_MS = [150, 450];

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export interface LoadModuleWithRetryOptions {
  retryDelaysMs?: readonly number[];
  sleep?: (ms: number) => Promise<void>;
  onRetryExhausted?: (error: unknown) => boolean;
}

export interface AutoReloadOptions {
  storage?: StorageLike | null;
  now?: number;
  cooldownMs?: number;
  reload?: () => void;
  recoveryTab?: string | null;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isDynamicImportError(error: unknown): boolean {
  if (!error) return false;
  const errObj = error as { name?: unknown; message?: unknown };
  const name = typeof errObj.name === 'string' ? errObj.name.toLowerCase() : '';
  const message =
    typeof error === 'string'
      ? error.toLowerCase()
      : typeof errObj.message === 'string'
      ? errObj.message.toLowerCase()
      : String(error).toLowerCase();

  if (name === 'chunkloaderror') {
    return true;
  }

  return DYNAMIC_IMPORT_ERROR_PATTERNS.some((pattern) => message.includes(pattern));
}

export function attemptGuardedReload(options: AutoReloadOptions = {}): boolean {
  const storage =
    options.storage !== undefined
      ? options.storage
      : typeof window !== 'undefined'
      ? window.sessionStorage
      : null;
  const now = options.now ?? Date.now();
  const cooldownMs = options.cooldownMs ?? DEFAULT_RELOAD_COOLDOWN_MS;
  const reload =
    options.reload ??
    (typeof window !== 'undefined' ? () => window.location.reload() : undefined);

  if (!reload) {
    return false;
  }

  try {
    if (storage) {
      const lastAttemptRaw = storage.getItem(CHUNK_RELOAD_STORAGE_KEY);
      const lastAttempt = lastAttemptRaw ? Number(lastAttemptRaw) : NaN;
      if (Number.isFinite(lastAttempt) && now - lastAttempt >= 0 && now - lastAttempt < cooldownMs) {
        return false;
      }
      storage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
      if (options.recoveryTab) {
        storage.setItem(RECOVERY_TAB_STORAGE_KEY, options.recoveryTab);
      }
    }
  } catch {
    // Ignore storage access errors (e.g., restricted private mode) and skip auto-reload to avoid loops
    return false;
  }

  reload();
  return true;
}

export function consumeRecoveryTab(storage?: StorageLike | null): string | null {
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.sessionStorage
      : null;
  if (!targetStorage) return null;

  try {
    const value = targetStorage.getItem(RECOVERY_TAB_STORAGE_KEY);
    if (value) {
      targetStorage.removeItem?.(RECOVERY_TAB_STORAGE_KEY);
      return value;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export async function loadModuleWithRetry<T>(
  importer: () => Promise<T>,
  options: LoadModuleWithRetryOptions = {}
): Promise<T> {
  const retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  const sleep = options.sleep ?? defaultSleep;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retryDelaysMs.length; attempt++) {
    try {
      return await importer();
    } catch (err) {
      lastError = err;
      const shouldRetry = isDynamicImportError(err) && attempt < retryDelaysMs.length;
      if (!shouldRetry) {
        break;
      }
      const delayMs = retryDelaysMs[attempt] ?? 0;
      if (delayMs > 0) {
        await sleep(delayMs);
      }
    }
  }

  if (isDynamicImportError(lastError) && options.onRetryExhausted) {
    const handledByReload = options.onRetryExhausted(lastError);
    if (handledByReload) {
      // Wait briefly while the browser navigates on reload; fall back to throwing if reload was blocked
      await sleep(2_500);
    }
  }

  throw lastError;
}

const failedLazyResetters = new Set<() => void>();

export function resetFailedLazyModules(): void {
  for (const reset of failedLazyResetters) {
    reset();
  }
  failedLazyResetters.clear();
}

export function saveRecoveryTab(tab: string | null | undefined, storage?: StorageLike | null): void {
  if (!tab) return;
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
      ? window.sessionStorage
      : null;
  if (!targetStorage) return;
  try {
    targetStorage.setItem(RECOVERY_TAB_STORAGE_KEY, tab);
  } catch {
    // Ignore storage errors
  }
}

export interface LazyWithRetryOptions {
  recoveryTab?: string;
}

export function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
  options: LazyWithRetryOptions = {}
): React.FC<React.ComponentProps<T>> {
  const resetLazy = () => {
    CurrentLazy = createLazyComponent();
  };

  const createLazyComponent = (): React.LazyExoticComponent<T> =>
    lazy<T>(async () => {
      try {
        return await loadModuleWithRetry(importer, {
          onRetryExhausted: () =>
            attemptGuardedReload({
              recoveryTab: options.recoveryTab ?? null,
            }),
        });
      } catch (err) {
        failedLazyResetters.add(resetLazy);
        throw err;
      }
    });

  let CurrentLazy: React.LazyExoticComponent<T> = createLazyComponent();

  const RetryableLazyComponent: React.FC<React.ComponentProps<T>> = (props) =>
    React.createElement(CurrentLazy as React.ComponentType<any>, props);

  return RetryableLazyComponent;
}
