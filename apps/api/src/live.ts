import { presence } from './presence.js'
import type { Server } from 'node:http'
import { randomUUID } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'
import { z } from 'zod'
import { sessionKey } from './sessions.js'
import { exchange, Refused, type Binding } from './replica.js'
import type { Database } from './database.js'

const base64 = z
  .string()
  .max(1500000)
  .regex(/^[A-Za-z0-9+/]*={0,2}$/)
const input = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('join'),
    workspace: z.uuid(),
    file: z.uuid(),
    user: z.uuid(),
    csrf: z.string().max(100),
    vector: base64,
  }),
  z.strictObject({ type: z.literal('update'), update: base64, seq: z.number().int().positive() }),
  z.strictObject({
    type: z.literal('cursor'),
    anchor: z.number().int().min(0).max(1048576),
    head: z.number().int().min(0).max(1048576),
    active: z.boolean(),
  }),
])
type Peer = {
  session: string
  binding?: Binding
  id: string
  name: string
  head: number
  anchor: number
  active: boolean
  last: number
  wake: () => void
  socket: WebSocket
}
export function live(server: Server, db: Database, origin: string, url: string) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1600000, perMessageDeflate: false })
  const peers = new Set<Peer>()
  const bus = presence(url, (e) => {
    for (const peer of peers)
      if (peer.binding?.workspace === e.workspace && peer.binding.file === e.file) peer.wake()
  })
  server.on('upgrade', (req, socket, head) => {
    const key = sessionKey(req.headers.cookie, origin)
    if (
      req.url !== '/api/v1/live' ||
      req.headers.origin !== origin ||
      !key ||
      peers.size >= 256 ||
      [...peers].filter((p) => p.session === key).length >= 32
    ) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      let revision = -1,
        vector: Buffer | undefined,
        queue = Promise.resolve(),
        waiting = 0
      let lastBroadcast = 0,
        signature = ''
      let windowStart = Date.now(),
        frames = 0,
        alive = true,
        tree = -1,
        lastRole = '',
        lastPresence = '',
        lastPath = ''
      const peer: Peer = {
        socket: ws,
        session: key,
        id: randomUUID(),
        name: '',
        head: 0,
        anchor: 0,
        active: false,
        last: Date.now(),
        wake: () => enqueue(),
      }
      function announce(rev: number, active: boolean, force = false) {
        if (!peer.binding || !peer.name) return
        const { file, workspace } = peer.binding
        const message = {
          file,
          workspace,
          id: peer.id,
          name: peer.name,
          head: peer.head,
          anchor: peer.anchor,
          idle: Date.now() - peer.last > 60000,
          active,
          revision: rev,
        }
        const current = JSON.stringify(message)
        if (force || signature !== current || Date.now() - lastBroadcast > 2500) {
          signature = current
          lastBroadcast = Date.now()
          bus.send(message)
        }
      }
      peers.add(peer)
      const deadline = setTimeout(() => {
        if (!peer.binding) ws.close(4401)
      }, 6000)
      function send(body: object) {
        if (ws.bufferedAmount > 4500000) {
          ws.close(1013)
          return
        }
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(body))
      }
      async function handle(raw?: string) {
        if (ws.readyState !== WebSocket.OPEN) return
        let update: Buffer | undefined, seq: number | undefined
        if (raw !== undefined) {
          let data
          try {
            data = input.parse(JSON.parse(raw))
          } catch {
            throw new Refused(4400)
          }
          if (data.type === 'join') {
            if (peer.binding) throw new Refused(4400)
            peer.binding = { ...data, session: key! }
            vector = Buffer.from(data.vector, 'base64')
          } else if (!peer.binding) throw new Refused(4401)
          else if (data.type === 'update') {
            update = Buffer.from(data.update, 'base64')
            seq = data.seq
          } else {
            peer.anchor = data.anchor
            peer.head = data.head
            peer.active = data.active
            peer.last = Date.now()
          }
        }
        const b = peer.binding
        if (!b) return
        const joining = revision === -1
        const { info, patch, changed } = await exchange(db, b, revision, vector, update)
        if (ws.readyState !== WebSocket.OPEN) return
        peer.name = info.name
        if (patch) vector = Buffer.from(patch.vector, 'base64')
        const others = [...peers].filter(
          (p) =>
            p !== peer && p.binding?.workspace === b.workspace && p.binding.file === b.file && p.name,
        )
        const cursors = others
          .filter((p) => p.active)
          .map((p) => ({
            id: p.id,
            name: p.name,
            anchor: p.anchor,
            head: p.head,
            idle: Date.now() - p.last > 60000,
          }))
        announce(info.revision, peer.active, changed)
        cursors.push(...bus.others(b.workspace, b.file))
        const presence = JSON.stringify(cursors)
        if (
          patch ||
          seq ||
          tree !== info.tree ||
          lastRole !== info.role ||
          lastPath !== info.path ||
          lastPresence !== presence
        ) {
          send({ type: 'state', ...info, patch, ack: seq, cursors })
          revision = info.revision
          tree = info.tree
          lastRole = info.role
          lastPath = info.path
          lastPresence = presence
        }
        if (changed || joining) for (const p of others) p.wake()
      }
      function enqueue(raw?: string) {
        if (waiting > 24) {
          ws.close(1013)
          return
        }
        if (waiting && raw === undefined) return
        waiting++
        queue = queue
          .then(() => handle(raw))
          .catch((e) => {
            ws.close(e instanceof Refused ? e.code : 1011)
          })
          .finally(() => {
            waiting--
          })
      }
      ws.on('message', (data, binary) => {
        if (Date.now() - windowStart > 1000) {
          windowStart = Date.now()
          frames = 0
        }
        if (binary || ++frames > 50) {
          ws.close(4400)
          return
        }
        enqueue(data.toString())
      })
      ws.on('error', () => ws.terminate())
      ws.on('pong', () => {
        alive = true
      })
      const heartbeat = setInterval(() => {
        if (!alive) return ws.terminate()
        alive = false
        ws.ping()
      }, 20000)
      const poll = setInterval(() => enqueue(), 1000)
      ws.on('close', () => {
        announce(Math.max(0, revision), false, true)
        peers.delete(peer)
        clearTimeout(deadline)
        clearInterval(heartbeat)
        clearInterval(poll)
      })
    })
  })
  return () => {
    for (const peer of peers) peer.socket.terminate()
    bus.stop()
    wss.close()
  }
}
