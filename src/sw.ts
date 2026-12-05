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
  ({ request }) => request.mode === 'navigate',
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

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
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

  const options: NotificationOptions = {
    body,
    icon: payload.icon || '/pwa-192x192.png',
    badge: payload.badge || '/pwa-192x192.png',
    tag: payload.tag || `pintu-${targetTab}-${targetRecordId || Date.now()}`,
    data: {
      url: targetUrl,
      targetTab,
      targetRecordId,
      createdAt: payload.createdAt || new Date().toISOString(),
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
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
