const CACHE_NAME = 'stockos-v1';
const STATIC_ASSETS = [
  '/',
  '/pages/login.html',
  '/pages/dashboard.html',
  '/pages/inventory.html',
  '/pages/sales.html',
  '/pages/stock.html',
  '/pages/logs.html',
  '/css/style.css',
  '/js/api.js',
  '/js/i18n.js',
  '/manifest.json'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(cacheNames => {
        return Promise.all(
          cacheNames
            .filter(name => name !== CACHE_NAME)
            .map(name => caches.delete(name))
        );
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return;

  if (url.origin === location.origin) {
    event.respondWith(
      caches.match(request)
        .then(cachedResponse => {
          const networkFetch = fetch(request)
            .then(response => {
              if (response.ok) {
                const responseClone = response.clone();
                caches.open(CACHE_NAME).then(cache => cache.put(request, responseClone));
              }
              return response;
            })
            .catch(() => cachedResponse);

          return cachedResponse || networkFetch;
        })
    );
  } else if (url.hostname === 'api.paystack.co') {
    event.respondWith(
      fetch(request).catch(() => caches.match(request))
    );
  }
});

self.addEventListener('sync', event => {
  if (event.tag === 'sync-payments') {
    event.waitUntil(syncPendingPayments());
  }
});

async function syncPendingPayments() {
  const db = await openDB();
  const tx = db.transaction('pendingPayments', 'readwrite');
  const store = tx.objectStore('pendingPayments');
  const payments = await store.getAll();

  for (const payment of payments) {
    try {
      const response = await fetch(`${API_BASE}/payments/verify/${payment.reference}`, {
        headers: { Authorization: `Bearer ${payment.token}` }
      });
      if (response.ok) {
        await store.delete(payment.reference);
      }
    } catch (err) {
      console.error('Sync failed for:', payment.reference);
    }
  }
}

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('StockOS', 1);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    request.onupgradeneeded = event => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('pendingPayments')) {
        db.createObjectStore('pendingPayments', { keyPath: 'reference' });
      }
      if (!db.objectStoreNames.contains('offlineSales')) {
        db.createObjectStore('offlineSales', { keyPath: 'id', autoIncrement: true });
      }
    };
  });
}