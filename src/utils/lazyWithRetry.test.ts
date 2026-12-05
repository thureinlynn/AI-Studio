import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  attemptGuardedReload,
  consumeRecoveryTab,
  isDynamicImportError,
  loadModuleWithRetry,
  RECOVERY_TAB_STORAGE_KEY,
  resetFailedLazyModules,
  saveRecoveryTab,
  type StorageLike,
} from './lazyWithRetry.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('isDynamicImportError', () => {
  it('detects browser dynamic import and chunk fetch TypeErrors', () => {
    assert.equal(
      isDynamicImportError(
        new TypeError('Failed to fetch dynamically imported module: https://example.com/src/components/SettingsView.tsx')
      ),
      true
    );
    assert.equal(
      isDynamicImportError(new Error('Importing a module script failed.')),
      true
    );
    assert.equal(
      isDynamicImportError(new Error('error loading dynamically imported module')),
      true
    );
    const chunkErr = new Error('Loading chunk 42 failed.');
    chunkErr.name = 'ChunkLoadError';
    assert.equal(isDynamicImportError(chunkErr), true);
  });

  it('returns false for regular application errors', () => {
    assert.equal(isDynamicImportError(new Error('Network timeout on API call')), false);
    assert.equal(isDynamicImportError(null), false);
    assert.equal(isDynamicImportError(undefined), false);
  });
});

describe('loadModuleWithRetry', () => {
  it('succeeds when a transient dynamic import failure recovers on retry', async () => {
    let calls = 0;
    const sleeps: number[] = [];

    const result = await loadModuleWithRetry(
      async () => {
        calls += 1;
        if (calls < 3) {
          throw new TypeError(
            'Failed to fetch dynamically imported module: https://example.com/src/components/SettingsView.tsx'
          );
        }
        return { default: 'SettingsViewComponent' };
      },
      {
        retryDelaysMs: [100, 200],
        sleep: async (ms) => {
          sleeps.push(ms);
        },
      }
    );

    assert.deepEqual(result, { default: 'SettingsViewComponent' });
    assert.equal(calls, 3);
    assert.deepEqual(sleeps, [100, 200]);
  });

  it('does not retry non-dynamic-import runtime errors', async () => {
    let calls = 0;
    await assert.rejects(
      () =>
        loadModuleWithRetry(
          async () => {
            calls += 1;
            throw new Error('Unexpected syntax bug');
          },
          {
            retryDelaysMs: [100, 200],
            sleep: async () => {},
          }
        ),
      /Unexpected syntax bug/
    );
    assert.equal(calls, 1);
  });

  it('invokes onRetryExhausted once all retries fail for dynamic import error', async () => {
    let exhaustedCalled = 0;
    await assert.rejects(
      () =>
        loadModuleWithRetry(
          async () => {
            throw new TypeError('Failed to fetch dynamically imported module: SettingsView.tsx');
          },
          {
            retryDelaysMs: [50],
            sleep: async () => {},
            onRetryExhausted: () => {
              exhaustedCalled += 1;
              return false;
            },
          }
        ),
      /Failed to fetch dynamically imported module/
    );
    assert.equal(exhaustedCalled, 1);
  });
});

describe('attemptGuardedReload and consumeRecoveryTab', () => {
  it('reloads once and skips repeat reloads within cooldown window', () => {
    const storage = createMemoryStorage();
    let reloadCount = 0;

    const first = attemptGuardedReload({
      storage,
      now: 10_000,
      cooldownMs: 15_000,
      recoveryTab: 'settings',
      reload: () => {
        reloadCount += 1;
      },
    });
    assert.equal(first, true);
    assert.equal(reloadCount, 1);
    assert.equal(storage.getItem(RECOVERY_TAB_STORAGE_KEY), 'settings');

    const secondImmediate = attemptGuardedReload({
      storage,
      now: 15_000,
      cooldownMs: 15_000,
      recoveryTab: 'settings',
      reload: () => {
        reloadCount += 1;
      },
    });
    assert.equal(secondImmediate, false);
    assert.equal(reloadCount, 1);

    const thirdAfterCooldown = attemptGuardedReload({
      storage,
      now: 30_000,
      cooldownMs: 15_000,
      recoveryTab: 'settings',
      reload: () => {
        reloadCount += 1;
      },
    });
    assert.equal(thirdAfterCooldown, true);
    assert.equal(reloadCount, 2);
  });

  it('consumes and clears recovery tab once', () => {
    const storage = createMemoryStorage();
    storage.setItem(RECOVERY_TAB_STORAGE_KEY, 'settings');
    assert.equal(consumeRecoveryTab(storage), 'settings');
    assert.equal(consumeRecoveryTab(storage), null);

    saveRecoveryTab('cargo', storage);
    assert.equal(storage.getItem(RECOVERY_TAB_STORAGE_KEY), 'cargo');
    assert.equal(consumeRecoveryTab(storage), 'cargo');

    assert.doesNotThrow(() => resetFailedLazyModules());
  });
});
