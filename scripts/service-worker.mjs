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
const index = new URL('./index.html', self.registration.scope).href;
self.addEventListener('install', event => event.waitUntil(caches.open(version).then(cache => cache.addAll(assets))));
self.addEventListener('message', event => {
  if (event.data === 'activate-update') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => event.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('makak-fit-') && key !== version).map(key => caches.delete(key))))
    .then(() => self.clients.claim())
));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(version).then(async cache => {
    if (event.request.mode === 'navigate') return await cache.match(index, { ignoreVary: true }) || fetch(event.request);
    return await cache.match(event.request, { ignoreVary: true }) || fetch(event.request);
  }));
});
`;
await writeFile(directory + '/sw.js', script);
