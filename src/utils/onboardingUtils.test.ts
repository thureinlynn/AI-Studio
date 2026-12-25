import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ONBOARDING_STORAGE_KEY,
  hasCompletedOnboarding,
  isDeepLinkRoute,
  markOnboardingCompleted,
  shouldAutoOpenOnboarding,
} from './onboardingUtils.ts';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

test('hasCompletedOnboarding and markOnboardingCompleted persist safely and survive errors', () => {
  const mem = createMemoryStorage();
  assert.equal(hasCompletedOnboarding(mem), false);

  markOnboardingCompleted(mem);
  assert.equal(mem.getItem(ONBOARDING_STORAGE_KEY), 'true');
  assert.equal(hasCompletedOnboarding(mem), true);

  const throwingStorage = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  assert.equal(hasCompletedOnboarding(throwingStorage), false);
  assert.doesNotThrow(() => markOnboardingCompleted(throwingStorage));
  assert.equal(hasCompletedOnboarding(null), false);
});

test('isDeepLinkRoute suppresses auto-open for shared trip, cargo partner, and admin links', () => {
  assert.equal(isDeepLinkRoute('/', ''), false);
  assert.equal(isDeepLinkRoute('/', '?tab=browse'), false);
  assert.equal(isDeepLinkRoute('/', '?tab=cargo'), false);

  assert.equal(isDeepLinkRoute('/trip/trip-123', ''), true);
  assert.equal(isDeepLinkRoute('/', '?trip=trip-123'), true);
  assert.equal(isDeepLinkRoute('/', '?partner=cargo-abc'), true);
  assert.equal(isDeepLinkRoute('/cargo/abc-express', ''), true);
  assert.equal(isDeepLinkRoute('/', '?tab=admin'), true);
});

test('shouldAutoOpenOnboarding only opens for first-time visitors on non-deep-link pages', () => {
  assert.equal(
    shouldAutoOpenOnboarding({ hasSeen: false, pathname: '/', search: '' }),
    true
  );
  assert.equal(
    shouldAutoOpenOnboarding({ hasSeen: true, pathname: '/', search: '' }),
    false
  );
  assert.equal(
    shouldAutoOpenOnboarding({ hasSeen: false, pathname: '/trip/abc', search: '' }),
    false
  );
  assert.equal(
    shouldAutoOpenOnboarding({ hasSeen: false, pathname: '/', search: '?partner=p1' }),
    false
  );
});
