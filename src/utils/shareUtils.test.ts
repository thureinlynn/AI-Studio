import test from 'node:test';
import assert from 'node:assert/strict';
import { sharePublicPage } from './shareUtils';

test('sharePublicPage invokes navigator.share synchronously before clipboard fallback on supported browsers', async () => {
  const events: string[] = [];
  let capturedPayload: Record<string, string> | null = null;

  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        share: (payload: Record<string, string>) => {
          events.push('navigator.share');
          capturedPayload = payload;
          return Promise.resolve();
        },
        clipboard: {
          writeText: async () => {
            events.push('clipboard.writeText');
          },
        },
      },
    });

    const promise = sharePublicPage({
      title: 'Khint Power',
      text: 'Cargo Service',
      url: 'https://luukyone.astronerd.me/khint-power',
    });

    // navigator.share MUST have been called synchronously before any microtask tick
    assert.deepEqual(events, ['navigator.share']);
    assert.deepEqual(capturedPayload, {
      title: 'Khint Power',
      text: 'Cargo Service',
      url: 'https://luukyone.astronerd.me/khint-power',
    });

    const result = await promise;
    assert.deepEqual(result, {
      url: 'https://luukyone.astronerd.me/khint-power',
      shared: true,
      copied: false,
      cancelled: false,
    });
  } finally {
    if (originalNavigator) {
      Object.defineProperty(globalThis, 'navigator', originalNavigator);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
  }
});

test('sharePublicPage respects AbortError cancellation and falls back to clipboard on NotAllowedError or missing share API', async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  try {
    // 1. User cancels native share sheet (AbortError) -> no error, not copied
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        share: () => Promise.reject(Object.assign(new Error('Cancelled'), { name: 'AbortError' })),
        clipboard: {
          writeText: async () => {
            throw new Error('Should not copy on user abort');
          },
        },
      },
    });
    const aborted = await sharePublicPage({
      title: 'Trip',
      text: 'Route',
      url: 'https://luukyone.astronerd.me/trip/trip-1',
    });
    assert.deepEqual(aborted, {
      url: 'https://luukyone.astronerd.me/trip/trip-1',
      shared: false,
      copied: false,
      cancelled: true,
    });

    // 2. Native share blocked (NotAllowedError in iframe) -> falls back to clipboard copy
    let copiedText = '';
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        share: () => Promise.reject(Object.assign(new Error('Permission denied'), { name: 'NotAllowedError' })),
        clipboard: {
          writeText: async (txt: string) => {
            copiedText = txt;
          },
        },
      },
    });
    const blockedFallback = await sharePublicPage({
      title: 'Trip',
      text: 'Route',
      url: 'https://luukyone.astronerd.me/trip/trip-1',
    });
    assert.equal(copiedText, 'https://luukyone.astronerd.me/trip/trip-1');
    assert.deepEqual(blockedFallback, {
      url: 'https://luukyone.astronerd.me/trip/trip-1',
      shared: false,
      copied: true,
      cancelled: false,
    });

    // 3. No navigator.share -> copies directly to clipboard
    copiedText = '';
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        clipboard: {
          writeText: async (txt: string) => {
            copiedText = txt;
          },
        },
      },
    });
    const desktopFallback = await sharePublicPage({
      title: 'Cargo',
      text: 'Service',
      url: 'https://luukyone.astronerd.me/khint-power',
    });
    assert.equal(copiedText, 'https://luukyone.astronerd.me/khint-power');
    assert.deepEqual(desktopFallback, {
      url: 'https://luukyone.astronerd.me/khint-power',
      shared: false,
      copied: true,
      cancelled: false,
    });
  } finally {
    if (originalNavigator) {
      Object.defineProperty(globalThis, 'navigator', originalNavigator);
    } else {
      delete (globalThis as Record<string, unknown>).navigator;
    }
  }
});
