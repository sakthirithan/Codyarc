/* global shell, Request, Response, URL */
// The production build prefixes this file with a public asset manifest.
const prefix = 'codyarc-static-v1-'
const name = prefix + shell.revision
const assets = new Map(shell.assets)
const scope = globalThis
function assetRequest(path) {
  return new Request(new URL(path, scope.location.origin), {
    credentials: 'omit',
    cache: 'reload',
    redirect: 'error',
    integrity: assets.get(path),
  })
}
async function install(repair = false) {
  const cache = await scope.caches.open(name)
  try {
    await cache.addAll(Array.from(assets.keys(), assetRequest))
  } catch (error) {
    if (!repair) await scope.caches.delete(name)
    throw error
  }
}
// Let the browser wait for all previous editor clients to close before activation.
scope.addEventListener('install', (event) => event.waitUntil(install()))
scope.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await scope.caches.keys()) {
        if (key.startsWith(prefix) && key !== name) await scope.caches.delete(key)
      }
    })(),
  ),
)

function fallback() {
  return new Response(
    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>CodyArc offline</title><main><h1>CodyArc</h1><p>Some editor files are missing from the offline cache. Reconnect and reload this page to restore them.</p><a href="/">Try again</a></main></html>',
    {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      },
    },
  )
}
async function respond(request, path) {
  const navigation = request.mode === 'navigate'
  try {
    const cache = await scope.caches.open(name)
    if (navigation) {
      const stored = await cache.keys()
      if (stored.length < assets.size) await install(true)
    }
    const cached = await cache.match(assetRequest(path))
    if (cached) return cached
    return await scope.fetch(assetRequest(path))
  } catch {
    try {
      return await scope.fetch(request)
    } catch {
      return navigation ? fallback() : Response.error()
    }
  }
}
scope.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET' || request.headers.has('Authorization') || request.headers.has('Range'))
    return
  const url = new URL(request.url)
  if (url.origin !== scope.location.origin || url.search) return
  const path = url.pathname === '/' ? '/index.html' : url.pathname
  if (!assets.has(path)) return
  event.respondWith(respond(request, path))
})
