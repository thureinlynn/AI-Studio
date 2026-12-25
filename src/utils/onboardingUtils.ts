export const ONBOARDING_STORAGE_KEY = 'luukyone_onboarding_shown_v1';
export const OPEN_ONBOARDING_EVENT = 'luukyone:open-onboarding';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function resolveStorage(explicit?: StorageLike | null): StorageLike | null {
  if (explicit !== undefined) return explicit;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function hasCompletedOnboarding(storage?: StorageLike | null): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    return store.getItem(ONBOARDING_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function markOnboardingCompleted(storage?: StorageLike | null): void {
  const store = resolveStorage(storage);
  if (!store) return;
  try {
    store.setItem(ONBOARDING_STORAGE_KEY, 'true');
  } catch {
    // Ignore storage quota or private-browsing errors
  }
}

export function isDeepLinkRoute(pathname: string, search: string): boolean {
  const cleanPath = (pathname || '/').split('?')[0].split('#')[0].toLowerCase();
  if (cleanPath.startsWith('/trip/') && cleanPath.length > '/trip/'.length) {
    return true;
  }
  if (
    (cleanPath.startsWith('/cargo/') && cleanPath.length > '/cargo/'.length) ||
    (cleanPath.startsWith('/partner/') && cleanPath.length > '/partner/'.length)
  ) {
    return true;
  }
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    if (params.get('trip')?.trim() || params.get('partner')?.trim()) {
      return true;
    }
    const tab = params.get('tab')?.trim().toLowerCase();
    if (tab === 'admin') {
      return true;
    }
  } catch {
    // Ignore malformed query strings
  }
  return false;
}

export function shouldAutoOpenOnboarding(params: {
  hasSeen: boolean;
  pathname: string;
  search: string;
}): boolean {
  if (params.hasSeen) return false;
  if (isDeepLinkRoute(params.pathname, params.search)) return false;
  return true;
}

export function openOnboardingTour(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_ONBOARDING_EVENT));
}
