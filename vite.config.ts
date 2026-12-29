import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const DEV_PWA_NOOP_VIRTUAL_ID = '\0/@vite-plugin-pwa/pwa-entry-point-loaded';

function createDevPwaGuardPlugin() {
  const selfDestroyingDevSw = `self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {}
    try {
      await self.registration.unregister();
    } catch {}
  })());
});`;

  return {
    name: 'disable-pwa-dev-hmr-guard',
    apply: 'serve' as const,
    enforce: 'pre' as const,
    resolveId(id: string) {
      if (id === '/@vite-plugin-pwa/pwa-entry-point-loaded') {
        return DEV_PWA_NOOP_VIRTUAL_ID;
      }
      return null;
    },
    load(id: string) {
      if (id === DEV_PWA_NOOP_VIRTUAL_ID) {
        return 'export default function registerDevSW() {}\n';
      }
      return null;
    },
    configureServer(server: any) {
      server.middlewares.use((req: any, res: any, next: () => void) => {
        const cleanUrl = (req.url || '').split('?')[0];
        if (cleanUrl === '/dev-sw.js') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(selfDestroyingDevSw);
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig(({command}) => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      createDevPwaGuardPlugin(),
      VitePWA({
        disable: command === 'serve',
        registerType: 'autoUpdate',
        includeAssets: [
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'robots.txt',
          'googlec247b0f225e80c29.html',
        ],
        manifest: {
          id: '/',
          name: 'LuuKyone',
          short_name: 'LuuKyone',
          description:
            'Free peer-to-peer baggage space classifieds connecting international travelers with senders.',
          theme_color: '#ffffff',
          background_color: '#f8fafc',
          display: 'standalone',
          orientation: 'portrait',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,jpeg,webp,svg,woff,woff2}'],
          globIgnores: [
            'assets/aistudio/Screenshot_*',
            'assets/aistudio/Gemini_Generated_Image_*',
          ],
          navigateFallbackDenylist: [/^\/api\//, /^\/__\//, /^\/ads\//, /^\/\.well-known\//, /^\/google[a-z0-9]+\.html$/],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
    ],
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('/scheduler/')) {
                return 'react-vendor';
              }
              if (id.includes('@firebase/firestore') || id.includes('firebase/firestore')) {
                return 'firebase-firestore';
              }
              if (id.includes('@firebase/auth') || id.includes('firebase/auth')) {
                return 'firebase-auth';
              }
              if (id.includes('@firebase/analytics') || id.includes('firebase/analytics')) {
                return undefined;
              }
              if (id.includes('/firebase/') || id.includes('/@firebase/')) {
                return 'firebase-core';
              }
              if (id.includes('/lucide-react/')) {
                return 'icons-vendor';
              }
            }
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
