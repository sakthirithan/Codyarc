import pg from 'pg'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'

const event = z.strictObject({
  instance: z.uuid(),
  file: z.uuid(),
  workspace: z.uuid(),
  id: z.uuid(),
  name: z.string().max(80),
  head: z.number().int().nonnegative(),
  anchor: z.number().int().nonnegative(),
  idle: z.boolean(),
  active: z.boolean(),
  revision: z.number().int().nonnegative(),
})
type Event = z.infer<typeof event>
type Outgoing = Omit<Event, 'instance'>

// Best effort only. Lost notifications are repaired by the durable revision check.
export function presence(url: string, wake: (e: Event) => void) {
  const instance = randomUUID()
  const recent = new Map<string, { value: Event; at: number }>()
  let client: pg.Client | undefined,
    closed = false,
    ready = false,
    pending = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  function connect() {
    if (closed) return
    const link = (client = new pg.Client({
      connectionString: url,
      connectionTimeoutMillis: 5000,
      query_timeout: 4000,
    }))
    function failed() {
      if (client !== link || closed) return
      ready = false
      client = undefined
      void link.end().catch(() => {})
      retry = setTimeout(connect, 2500)
    }
    link.on('error', failed)
    link.on('end', failed)
    link.on('notification', (message) => {
      if (!message.payload || closed) return
      let e: Event
      try {
        e = event.parse(JSON.parse(message.payload))
      } catch {
        return
      }
      if (e.instance === instance) return
      if (e.active) {
        if (recent.size >= 1500 && !recent.has(e.id)) return
        recent.set(e.id, { value: e, at: Date.now() })
      } else recent.delete(e.id)
      wake(e)
    })
    void link
      .connect()
      .then(() => link.query('LISTEN codyarc_presence_v1'))
      .then(() => {
        if (client === link) ready = true
      })
      .catch(failed)
  }
  connect()
  const cleanup = setInterval(() => {
    for (const [id, entry] of recent) if (Date.now() - entry.at > 7500) recent.delete(id)
  }, 1500)
  return {
    send(data: Outgoing) {
      if (!ready || !client || pending >= 64 || closed) return
      pending++
      void client
        .query("SELECT pg_notify('codyarc_presence_v1',$1)", [JSON.stringify({ ...data, instance })])
        .catch(() => {})
        .finally(() => {
          pending--
        })
    },
    others(workspace: string, file: string) {
      return [...recent.values()]
        .filter(({ value: e }) => e.workspace === workspace && e.file === file)
        .map(({ value: { id, name, anchor, head, idle } }) => ({ id, name, anchor, head, idle }))
    },
    stop() {
      closed = true
      clearInterval(cleanup)
      clearTimeout(retry)
      void client?.end().catch(() => {})
      recent.clear()
    },
  }
}
