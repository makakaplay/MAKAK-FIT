import process from 'node:process';
import { createHash } from 'node:crypto';
import { relative, sep } from 'node:path';
import { URL } from 'node:url';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const directory = process.argv[2] ?? 'dist';
const classic = process.env.VITE_MAKAK_FIT_CLASSIC === 'true';
const candidates = (await readdir(directory, { recursive: true, withFileTypes: true }))
  .filter(entry => entry.isFile() && entry.name !== 'sw.js')
  .map(entry => './' + relative(directory, entry.parentPath + '/' + entry.name).split(sep).join('/'))
  .sort();
const shell = classic ? candidates : candidates.filter(file => !/^\.\/(ocr\/|exercises\/|assets\/(tesseract|worker\.|scene-))/.test(file));
const hash = createHash('sha256').update(await readFile(new URL(import.meta.url)));
for (const file of candidates) hash.update(await readFile(directory + '/' + file.slice(2)));
const version = 'makak-fit-' + hash.digest('hex').slice(0, 20);
const script = `
const assets = ${JSON.stringify(shell)};
const version = ${JSON.stringify(version)};
const classic = ${JSON.stringify(classic)};
const scope = self.registration.scope;
const index = new URL('./index.html', scope).href;

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(version);
  await cache.addAll(assets.map(asset => new Request(new URL(asset, scope), { cache: 'reload' })));
  // A stale local onboarding shell must not hold an online cloud deployment back.
  // Activating does not reload pages that may have unsaved edits.
  if (!classic) await self.skipWaiting();
})()));

self.addEventListener('message', event => {
  if (event.data === 'activate-update') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => event.waitUntil((async () => {
  const older = (await caches.keys()).filter(key => key.startsWith('makak-fit-') && key !== version);
  // Keep the immediate predecessor so an already open tab can still load its chunks.
  await Promise.all((classic ? older : older.slice(0, -1)).map(key => caches.delete(key)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(scope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(version);
    if (request.mode === 'navigate') {
      if (classic) return await cache.match(index) || fetch(request);
      try {
        // Always obtain the current cloud HTML; hashed static assets stay cache-first.
        const live = await fetch(request, { cache: 'no-cache' });
        if (live.status < 500) return live;
        return await cache.match(index) || live;
      } catch (error) {
        const offline = await cache.match(index);
        if (offline) return offline;
        throw error;
      }
    }
    const current = await cache.match(request, { ignoreVary: true });
    if (current) return current;
    // Only consult the predecessor for immutable build assets, not HTML or data.
    if (!classic && request.url.startsWith(new URL('./assets/', scope).href)) {
      const older = (await caches.keys()).filter(key => key.startsWith('makak-fit-') && key !== version).at(-1);
      const oldAsset = older && await (await caches.open(older)).match(request, { ignoreVary: true });
      if (oldAsset) return oldAsset;
    }
    // These optional public assets are omitted from install to keep the cloud shell light.
    // Once used, retain only the known local exercise files in this release's cache.
    const relativeAsset = request.url.slice(scope.length);
    const exerciseImage = /^exercises\\/(?:motion-previews|motion-frame-[0-5]|muscle-groups)\\.webp$/.test(relativeAsset);
    const exerciseScene = /^assets\\/scene-[A-Za-z0-9_-]+\\.js$/.test(relativeAsset);
    if (!classic && !request.headers.has('Range') && (exerciseImage || exerciseScene)) {
      const response = await fetch(request);
      const contentType = response.headers.get('content-type') || '';
      const correctType = exerciseImage ? contentType.startsWith('image/webp') : /javascript|ecmascript/.test(contentType);
      if (response.status === 200 && response.type === 'basic' && !response.redirected && correctType) {
        try { await cache.put(request, response.clone()); }
        catch { /* A full or disabled cache must not break the on-line view. */ }
      }
      return response;
    }
    return fetch(request);
  })());
});
`;
await writeFile(directory + '/sw.js', script);
