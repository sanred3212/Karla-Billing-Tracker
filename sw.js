const CACHE='karla-billing-v2-cache-cloud-2';
const ASSETS=['./','./index.html','./styles.css','./storage.js','./utils.js','./rtms.js','./counseling.js','./history.js','./reports.js','./settings.js','./google-sync.js','./app.js','./manifest.json'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS))));
self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))));
