import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_VERSION,
  CLEARABLE_CACHE_KEYS,
  checkForAppUpdate,
  clearAppCache,
  extractEntryScriptPath,
} from './appMaintenance.ts';

test('clearAppCache removes only safe temporary keys and deletes browser caches', async () => {
  const removedKeys: string[] = [];
  const deletedCaches: string[] = [];

  const result = await clearAppCache({
    localStorage: {
      removeItem(key: string) {
        removedKeys.push(key);
      },
    },
    caches: {
      async keys() {
        return ['workbox-precache-v2', 'luukyone-runtime-v1'];
      },
      async delete(name: string) {
        deletedCaches.push(name);
        return true;
      },
    },
  });

  assert.equal(result.clearedLocalKeys, CLEARABLE_CACHE_KEYS.length);
  assert.equal(result.clearedBrowserCaches, 2);
  assert.deepEqual(deletedCaches, ['workbox-precache-v2', 'luukyone-runtime-v1']);
  assert.equal(removedKeys.includes('luukyone_auth_user_v2'), false);
  assert.equal(removedKeys.includes('luukyone_lang'), false);
  assert.equal(removedKeys.includes('luukyone_theme'), false);
  assert.equal(removedKeys.includes('luukyone_onboarding_shown_v1'), false);
});

test('extractEntryScriptPath finds hashed Vite entry bundle URL from HTML', () => {
  const html = '<!doctype html><script type="module" crossorigin src="/assets/index-ABC123xy.js"></script>';
  assert.equal(extractEntryScriptPath(html), '/assets/index-ABC123xy.js');
  assert.equal(extractEntryScriptPath('<html><script type="module" src="/src/main.tsx"></script></html>'), null);
});

test('checkForAppUpdate detects new bundle, up-to-date, waiting SW, and offline states', async () => {
  const swPending = await checkForAppUpdate({
    checkServiceWorker: async () => true,
    now: () => new Date('2026-12-27T12:00:00Z'),
  });
  assert.equal(swPending.status, 'update_available');
  assert.equal(swPending.reason, 'service_worker');
  assert.equal(swPending.currentVersion, APP_VERSION);

  const newBundle = await checkForAppUpdate({
    checkServiceWorker: async () => false,
    currentScriptSrc: '/assets/index-OLD.js',
    fetchFn: (async () =>
      new Response('<script type="module" src="/assets/index-NEW.js"></script>', {
        status: 200,
      })) as typeof fetch,
  });
  assert.equal(newBundle.status, 'update_available');
  assert.equal(newBundle.reason, 'new_bundle');

  const current = await checkForAppUpdate({
    checkServiceWorker: async () => false,
    currentScriptSrc: '/assets/index-SAME.js',
    fetchFn: (async () =>
      new Response('<script type="module" src="/assets/index-SAME.js"></script>', {
        status: 200,
      })) as typeof fetch,
  });
  assert.equal(current.status, 'up_to_date');

  const offline = await checkForAppUpdate({
    checkServiceWorker: async () => false,
    fetchFn: (async () => {
      throw new Error('network down');
    }) as typeof fetch,
  });
  assert.equal(offline.status, 'offline');
  assert.equal(offline.reason, 'network_error');
});
