import type { IncomingMessage } from 'node:http'
import type { ProxyOptions } from 'vite'

const target = 'http://127.0.0.1:4100'

type LocalRequest = Pick<IncomingMessage, 'headers' | 'method'> & {
  socket: Pick<IncomingMessage['socket'], 'localPort' | 'remoteAddress'>
}

// Both HTTP and WebSocket upgrades pass through this check. Only translate
// a browser origin that belongs to this exact loopback Vite listener.
export function localApiRequest(req: LocalRequest) {
  const { host, origin, upgrade } = req.headers
  const port = req.socket.localPort
  if (
    !port ||
    !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
    (host !== 'localhost:' + port && host !== '127.0.0.1:' + port && host !== '[::1]:' + port)
  )
    return false
  if (req.headers['sec-fetch-site'] === 'cross-site') return false
  if (!origin) {
    if (upgrade || req.method !== 'GET') return false
    return
  }
  if (origin !== 'http://' + host) return false
  req.headers.origin = target
}

export const localApi: ProxyOptions = { target, changeOrigin: true, ws: true, bypass: localApiRequest }

export const localInbox: ProxyOptions = {
  target: 'http://127.0.0.1:18025',
  changeOrigin: true,
  rewrite: () => '/',
  bypass(req) {
    if (req.method !== 'GET' || req.headers.upgrade || localApiRequest(req) === false) return false
    delete req.headers.cookie
    delete req.headers.authorization
  },
}
