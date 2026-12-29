import { describe, expect, it } from 'vitest'
import { localApiRequest } from '../build/local-api'

function request(headers: Record<string, string> = {}, method = 'POST') {
  return {
    headers: { host: 'localhost:5173', ...headers } as Record<string, string>,
    socket: { localPort: 5173, remoteAddress: '::1' },
    method,
  }
}

describe('Windows local Vite account proxy', () => {
  it('forwards same-origin HTTP and WebSocket requests to the local website', () => {
    for (const req of [
      request({ origin: 'http://localhost:5173' }),
      request({ origin: 'http://127.0.0.1:5173', host: '127.0.0.1:5173', upgrade: 'websocket' }, 'GET'),
    ]) {
      expect(localApiRequest(req)).toBeUndefined()
      expect(req.headers.origin).toBe('http://127.0.0.1:4100')
    }
    expect(localApiRequest(request({}, 'GET'))).toBeUndefined()
  })
  it('rejects remote clients, mismatched origins, and missing origins for writes and upgrades', () => {
    const remote = request({ origin: 'http://localhost:5173' })
    remote.socket.remoteAddress = '192.0.2.1'
    for (const req of [
      remote,
      request(),
      request({ upgrade: 'websocket' }, 'GET'),
      request({ origin: 'http://localhost:5174' }),
      request({ origin: 'http://127.0.0.1:4100' }),
      request({ host: 'other.test:5173', origin: 'http://other.test:5173' }),
      request({ origin: 'https://other.test', upgrade: 'websocket' }, 'GET'),
      request({ 'sec-fetch-site': 'cross-site' }, 'GET'),
    ])
      expect(localApiRequest(req)).toBe(false)
  })
})
