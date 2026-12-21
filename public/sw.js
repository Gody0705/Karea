// Karea : service worker des notifications.
// Il ne met AUCUNE page en cache (pas de gestionnaire « fetch ») : les pages viennent toujours du réseau,
// l'ancien faux écran « hors ligne » ne peut pas revenir.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      // Nettoyage des caches laissés par une ancienne version
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

// iPhone, iPad et Safari : chaque notification reçue doit être affichée, sinon Safari coupe l'abonnement
const UA = self.navigator.userAgent || '';
const APPLE = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS|OPR/.test(UA));

const OPEN_MESSAGE = 'karea-push-open';

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const visible = windows.some((client) => client.visibilityState === 'visible');
      // Karea est ouvert devant la personne : l'appli montre déjà l'appel ou le message.
      // On retire seulement l'ancienne notification du même sujet (ex. « Appel vidéo entrant » devenu manqué).
      if (visible && !APPLE) {
        const old = await self.registration.getNotifications({ tag: payload.tag || 'karea' });
        old.forEach((notification) => notification.close());
        return;
      }

      const isCall = payload.kind === 'call';
      await self.registration.showNotification(payload.title || 'Karea', {
        body: payload.body || '',
        tag: payload.tag || 'karea',
        renotify: Boolean(payload.renotify),
        requireInteraction: Boolean(payload.requireInteraction),
        icon: '/icons/karea-192.png',
        vibrate: isCall ? [400, 200, 400, 200, 400, 200, 400] : [200, 100, 200],
        timestamp: Date.now(),
        data: { url: payload.url || '/discover', focusOnly: Boolean(payload.focusOnly) },
      });
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data || {};
  event.notification.close();
  const target = new URL(data.url || '/discover', self.location.origin);
  if (target.origin !== self.location.origin) return;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open) {
        try {
          await open.focus();
        } catch {
          // fenêtre déjà au premier plan
        }
        // Appel : la fenêtre « Décrocher » s'affiche sur n'importe quelle page, on ne change pas de page
        if (!data.focusOnly) open.postMessage({ type: OPEN_MESSAGE, url: target.pathname + target.search });
        return;
      }
      await self.clients.openWindow(target.href);
    })()
  );
});
