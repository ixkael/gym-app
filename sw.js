// Offline support. Each release is saved whole in its own cache, and the app
// keeps using the release it started with until the page asks to switch. So a
// new release can download at any time without replacing the app mid-session.
const VERSION = '317e0e59129f'
const FILES = ["./","assets/index-BunGWf51.js","assets/scene-uX6bnKlu.js","assets/body-DDFih5nA.bin","assets/index-BbtpYAVe.css","manifest.webmanifest","icon-180.png","icon-512.png"]
const PREFIX = 'gym-app-'
const POINTER = PREFIX + 'current'
const KEY = new URL('./__current', self.registration.scope).href

const readCurrent = async () => {
  const hit = await (await caches.open(POINTER)).match(KEY)
  const version = hit && await hit.text()
  return version && await caches.has(PREFIX + version) ? version : null
}
const writeCurrent = async v => (await caches.open(POINTER)).put(KEY, new Response(v))

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(PREFIX + VERSION)
  await cache.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))
  if (!await readCurrent()) await writeCurrent(VERSION)
  await self.skipWaiting()
})()))
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return
  e.respondWith((async () => {
    const cache = await caches.open(PREFIX + (await readCurrent() ?? VERSION))
    const hit = await cache.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })
    return hit ?? fetch(e.request)
  })())
})

self.addEventListener('message', e => {
  const port = e.ports[0]
  e.waitUntil((async () => {
    if (e.data === 'update-ready?') port.postMessage(await readCurrent() !== VERSION)
    if (e.data === 'switch') {
      await writeCurrent(VERSION)
      for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== POINTER && k !== PREFIX + VERSION) await caches.delete(k)
      port.postMessage(true)
    }
  })())
})
