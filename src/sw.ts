/// <reference lib="webworker" />

import { clientsClaim } from 'workbox-core';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { CacheFirst, NetworkFirst } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
};

cleanupOutdatedCaches();
self.skipWaiting();
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST || []);

registerRoute(
  ({ request, url }) =>
    request.mode === 'navigate' &&
    !url.pathname.startsWith('/api/') &&
    !url.pathname.startsWith('/__/auth'),
  new NetworkFirst({
    cacheName: 'pintu-html-navigation',
    networkTimeoutSeconds: 4,
    plugins: [
      new CacheableResponsePlugin({
        statuses: [200],
      }),
    ],
  }),
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  }),
);

interface PintuPushPayload {
  title?: string;
  body?: string;
  tag?: string;
  icon?: string;
  badge?: string;
  targetTab?: string;
  targetRecordId?: string;
  url?: string;
  createdAt?: string;
}

const SW_PREFS_CACHE = 'pintu-sw-prefs-v1';
const SW_SOUND_PREF_KEY = '/__pintu_sw_push_sound__';
let swPushSoundCache: boolean | null = null;

async function getSwPushSoundEnabled(): Promise<boolean> {
  if (swPushSoundCache !== null) return swPushSoundCache;
  try {
    const cache = await caches.open(SW_PREFS_CACHE);
    const res = await cache.match(SW_SOUND_PREF_KEY);
    if (res) {
      const txt = (await res.text()).trim();
      swPushSoundCache = txt !== 'false';
      return swPushSoundCache;
    }
  } catch {
    // ignore cache read failures
  }
  swPushSoundCache = true;
  return true;
}

async function setSwPushSoundEnabled(enabled: boolean): Promise<void> {
  swPushSoundCache = Boolean(enabled);
  try {
    const cache = await caches.open(SW_PREFS_CACHE);
    await cache.put(
      SW_SOUND_PREF_KEY,
      new Response(swPushSoundCache ? 'true' : 'false', {
        headers: { 'content-type': 'text/plain' },
      }),
    );
  } catch {
    // ignore cache write failures
  }
}

interface ExtendedNotificationOptions extends NotificationOptions {
  renotify?: boolean;
  vibrate?: number[];
}

self.addEventListener('message', (event) => {
  if (!event.data || typeof event.data !== 'object') return;
  if (event.data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  } else if (event.data.type === 'SET_PUSH_SOUND') {
    event.waitUntil(setSwPushSoundEnabled(Boolean(event.data.enabled)));
  }
});

self.addEventListener('push', (event) => {
  let payload: PintuPushPayload = {};
  if (event.data) {
    try {
      payload = event.data.json() as PintuPushPayload;
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = payload.title || 'PINTU · Notifikasi Layanan';
  const body = payload.body || 'Terdapat pembaruan informasi atau pengingat agenda di aplikasi PINTU.';
  const targetTab = payload.targetTab || 'dashboard';
  const targetRecordId = payload.targetRecordId || '';
  const targetUrl =
    payload.url ||
    `/?tab=${encodeURIComponent(targetTab)}${
      targetRecordId ? `&recordId=${encodeURIComponent(targetRecordId)}` : ''
    }`;

  event.waitUntil(
    (async () => {
      const soundEnabled = await getSwPushSoundEnabled();
      const options: ExtendedNotificationOptions = {
        body,
        icon: payload.icon || '/pwa-192x192.png',
        badge: payload.badge || '/pwa-192x192.png',
        tag: payload.tag || `pintu-${targetTab}-${targetRecordId || Date.now()}`,
        silent: !soundEnabled,
        renotify: true,
        ...(soundEnabled ? { vibrate: [180, 90, 180] } : {}),
        data: {
          url: targetUrl,
          targetTab,
          targetRecordId,
          createdAt: payload.createdAt || new Date().toISOString(),
        },
      };

      await self.registration.showNotification(title, options);

      if (soundEnabled) {
        const windowClients = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin)) {
            client.postMessage({
              type: 'PINTU_PUSH_RECEIVED',
              title,
              body,
              targetTab,
              targetRecordId,
            });
          }
        }
      }
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification.data || {}) as {
    url?: string;
    targetTab?: string;
    targetRecordId?: string;
  };
  const targetTab = data.targetTab || 'dashboard';
  const targetRecordId = data.targetRecordId || '';
  const targetPath =
    data.url ||
    `/?tab=${encodeURIComponent(targetTab)}${
      targetRecordId ? `&recordId=${encodeURIComponent(targetRecordId)}` : ''
    }`;
  const fullTargetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client && client.url.startsWith(self.location.origin)) {
          await client.focus();
          client.postMessage({
            type: 'PINTU_NOTIFICATION_CLICK',
            targetTab,
            targetRecordId,
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullTargetUrl);
      }
      return undefined;
    }),
  );
});
