// Offline support for every page of Computer Science Explorations.
// Serves the cached copy first, refreshes it in the background, and tells
// open pages when a newer build (APP_BUILD in shared/shell.js) has arrived.
// Every app on sonusario.github.io shares one Cache Storage, so this worker
// only ever touches caches whose names start with its own prefix.
const PREFIX = 'computer_science_explorations-';
const CACHE = PREFIX + 'v9';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'shared/shell.css', 'shared/shell.js', 'shared/postfix.js',
  'chomsky/', 'chomsky/index.html', 'chomsky/chomsky.css', 'chomsky/machines.js', 'chomsky/grammars.js',
  'chomsky/examples.js', 'chomsky/lessons.js', 'chomsky/ui.js', 'chomsky/learn.js', 'chomsky/proofs.html',
  'lambda/', 'lambda/index.html', 'lambda/lambda.css', 'lambda/pts.js', 'lambda/lessons.js', 'lambda/ui.js',
  'reference/', 'reference/index.html',
  'gates/', 'gates/index.html', 'gates/gates.css', 'gates/logic.js', 'gates/script.js', 'gates/lessons.js', 'gates/ui.js',
  'ratify/', 'ratify/index.html', 'ratify/reference.html', 'ratify/ratify.css', 'ratify/core.js', 'ratify/native.js', 'ratify/lessons.js',
  'ratify/exercises.js', 'ratify/worker.js', 'ratify/ui.js',
  'complexity/', 'complexity/index.html', 'complexity/complexity.css', 'complexity/machine.js', 'complexity/lessons.js', 'complexity/ui.js',
  'curry-howard/', 'curry-howard/index.html', 'curry-howard/chl.css', 'curry-howard/chl.js', 'curry-howard/lessons.js', 'curry-howard/ui.js'
];
const buildOf = text => { const m = /APP_BUILD = ['"]([^'"]*)['"]/.exec(text || ''); return m ? m[1] : ''; };
const ONE = { ignoreSearch: true, ignoreVary: true };

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => e.waitUntil((async () => {
  const names = await caches.keys();
  await Promise.all(names.filter(n => n.startsWith(PREFIX) && n !== CACHE).map(n => caches.delete(n)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // The About panel's Check for update and Reload ask for the live copy.
  if (e.request.cache === 'reload' && e.request.mode !== 'navigate') return;
  const key = new Request(url.origin + url.pathname);
  const isShell = url.pathname.endsWith('/shared/shell.js');
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(key, ONE);
    const seen = hit && isShell ? hit.clone() : null;
    const refresh = (async () => {
      try {
        const r = await fetch(e.request, { cache: 'no-store' });
        if (!r || !r.ok) return null;
        if (seen) {
          const [a, b] = await Promise.all([seen.text(), r.clone().text()]);
          const ba = buildOf(a), bb = buildOf(b);
          if (bb && ba !== bb) {
            const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
            for (const w of wins) w.postMessage({ type: 'update-ready', build: bb });
          }
        }
        await c.put(key, r.clone());
        return r;
      } catch (err) { return null; }
    })();
    if (hit) { e.waitUntil(refresh); return hit; }
    const fresh = await refresh;
    return fresh || new Response('Offline, and this page has not been cached yet.', { status: 504, headers: { 'Content-Type': 'text/plain' } });
  }));
});
