import * as Y from 'yjs'
import { m } from './monaco'
import { account } from './account'
import { notify, put, read, refresh, report, tabs } from '../stores'
import { editor, update, session, type Doc } from './editor'

type Peer = { id: string; name: string; anchor: number; head: number; idle: boolean }
type Packet = {
  role: string
  path: string
  tree: number
  cursors: Peer[]
  ack?: number
  patch?: { vector: string; update: string }
}
type Replica = { bytes: Uint8Array; pending: boolean }
const decode = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0))
function encode(bytes: Uint8Array) {
  let s = ''
  for (let n = 0; n < bytes.length; n += 8192) s += String.fromCharCode(...bytes.subarray(n, n + 8192))
  return btoa(s)
}
const remote = Symbol('server')
export class SharedDoc {
  private y = new Y.Doc()
  private text = this.y.getText('source')
  private undoer = new Y.UndoManager(this.text, { trackedOrigins: new Set([this]) })
  private client?: WebSocket
  private applying = false
  private initialized = false
  private disposed = false
  private vector?: Uint8Array
  private seq = 0
  private ack = 0
  private inflight = 0
  private tree = -1
  private retry = 0
  private timer?: ReturnType<typeof setTimeout>
  private flushTimer?: ReturnType<typeof setTimeout>
  private cursorTimer?: ReturnType<typeof setTimeout>
  private subscriptions: m.IDisposable[] = []
  private decorations: string[] = []
  private key: string
  private user: string
  private file: string
  private project: string
  role = 'viewer'
  status = 'Connecting'
  peers: Peer[] = []
  following?: string
  follow(id: string) {
    this.following = this.following === id ? undefined : id
    this.mark()
    update()
  }
  get locked() {
    return (
      !this.initialized ||
      this.role === 'viewer' ||
      this.status === 'Access ended' ||
      this.status === 'Sync blocked'
    )
  }
  get pending() {
    return this.seq !== this.ack
  }
  constructor(
    private d: Doc,
    project: string,
    file: string,
    user: string,
  ) {
    this.user = user
    this.file = file
    this.project = project
    this.key = 'replica:' + user + ':' + project + ':' + file
    void this.restore()
  }
  private async restore() {
    try {
      const stored = await read<Replica>(this.key)
      if (this.disposed) return
      if (stored) {
        Y.applyUpdate(this.y, stored.bytes, remote)
        if (stored.pending) this.seq++
      }
    } catch (e) {
      report(e)
    }
    if (this.disposed) return
    this.y.on('update', (_bytes: Uint8Array, origin: unknown) => {
      if (origin !== remote) {
        this.seq++
        this.schedule()
        this.d.status = 'unsaved'
        this.d.draft = false
        update()
      }
      this.persist()
    })
    this.text.observe((event, tx) => {
      if (tx.origin === this || !this.initialized) return
      this.applying = true
      try {
        let n = 0
        const edits: m.editor.IIdentifiedSingleEditOperation[] = []
        for (const op of event.delta) {
          if (op.retain) n += op.retain
          else {
            const from = this.d.model.getPositionAt(n)
            n += op.delete ?? 0
            edits.push({
              range: m.Range.fromPositions(from, this.d.model.getPositionAt(n)),
              text: typeof op.insert === 'string' ? op.insert : '',
            })
          }
        }
        this.d.model.applyEdits(edits)
        if (this.d.model.getValue() !== this.text.toString()) this.d.model.setValue(this.text.toString())
      } finally {
        this.applying = false
      }
    })
    this.connect()
    window.addEventListener('online', this.online)
  }
  private persist() {
    const seq = this.seq
    const pending = this.pending
    void put(this.key, { bytes: Y.encodeStateAsUpdate(this.y), pending })
      .then(() => {
        if (!this.disposed && this.seq === seq && pending === this.pending) {
          this.d.draft = pending
          update()
        }
      })
      .catch(() =>
        notify(
          'Cannot store the shared draft on this device. Download a recovery copy before closing.',
          'error',
        ),
      )
  }
  private online = () => {
    if (this.client?.readyState === WebSocket.CLOSED && this.timer) {
      clearTimeout(this.timer)
      this.connect()
    }
  }
  private connect() {
    const session = account.getState().session
    if (!session || session.user.id !== this.user || this.disposed) return
    const url = new URL('/api/v1/live', location.href)
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = (this.client = new WebSocket(url))
    ws.onopen = () =>
      ws.send(
        JSON.stringify({
          type: 'join',
          workspace: this.project,
          file: this.file,
          user: this.user,
          csrf: session.csrf,
          vector: encode(Y.encodeStateVector(this.y)),
        }),
      )
    ws.onmessage = (e) => {
      if (this.disposed) return
      try {
        this.receive(JSON.parse(e.data))
      } catch (err) {
        report(err)
        ws.close(4400)
      }
    }
    ws.onclose = (e) => {
      if (this.disposed) return
      this.vector = undefined
      this.inflight = 0
      this.peers = []
      this.mark()
      if ([4401, 4403, 4404, 4409, 4400].includes(e.code)) {
        this.status = e.code === 4400 || e.code === 4409 ? 'Sync blocked' : 'Access ended'
        this.d.status = 'error'
        notify(
          this.d.path + ' · ' + this.status + '. Keep a recovery copy of any unsaved edits.',
          'error',
        )
        refresh()
      } else {
        this.status = 'Offline'
        this.timer = setTimeout(
          () => this.connect(),
          Math.min(20000, 400 * 2 ** Math.min(6, this.retry++)) + Math.random() * 300,
        )
      }
      update()
    }
  }
  private receive(packet: Packet) {
    if (this.role !== packet.role && this.initialized) refresh()
    this.role = packet.role
    if (packet.patch) {
      Y.applyUpdate(this.y, decode(packet.patch.update), remote)
      this.vector = decode(packet.patch.vector)
      this.status = 'Live'
      this.retry = 0
      if (!this.initialized) {
        this.initialized = true
        this.d.model.setValue(this.text.toString())
        this.d.model.setEOL(m.editor.EndOfLineSequence.LF)
        this.subscriptions.push(
          this.d.model.onDidChangeContent((e) => {
            if (this.applying || this.locked) return
            this.y.transact(() => {
              for (const c of [...e.changes].sort((a, b) => b.rangeOffset - a.rangeOffset)) {
                if (c.rangeLength) this.text.delete(c.rangeOffset, c.rangeLength)
                if (c.text) this.text.insert(c.rangeOffset, c.text.replace(/\r\n?/g, '\n'))
              }
            }, this)
          }),
        )
      }
      this.cursor()
    }
    if (packet.ack && packet.ack === this.inflight) {
      this.ack = packet.ack
      this.inflight = 0
      this.persist()
    }
    if (this.tree !== -1 && this.tree !== packet.tree) refresh()
    this.tree = packet.tree
    if (this.d.path !== packet.path && !tabs.getState().docs.some((doc) => doc.path === packet.path)) {
      this.d.path = packet.path
      session()
      refresh()
    }
    this.peers = packet.cursors
    this.mark()
    this.d.status = this.pending ? 'unsaved' : 'saved'
    if (this.pending) this.schedule()
    update()
  }
  private schedule() {
    if (this.flushTimer) return
    this.flushTimer = setTimeout(() => {
      this.flushTimer = undefined
      this.flush()
    }, 80)
  }
  private flush() {
    if (
      !this.pending ||
      this.locked ||
      this.inflight ||
      !this.vector ||
      this.client?.readyState !== WebSocket.OPEN
    )
      return
    const update = encode(Y.encodeStateAsUpdate(this.y, this.vector))
    if (update.length > 1500000) {
      this.client.close(4409)
      return
    }
    this.inflight = this.seq
    this.client.send(JSON.stringify({ type: 'update', update, seq: this.seq }))
  }
  async save() {
    this.flush()
    const end = Date.now() + 4000
    while (this.pending && this.inflight && Date.now() < end) await new Promise((r) => setTimeout(r, 50))
    return !this.pending
  }
  history(redo: boolean) {
    if (this.locked) return
    if (redo) this.undoer.redo()
    else this.undoer.undo()
  }
  cursor() {
    if (this.cursorTimer) return
    this.cursorTimer = setTimeout(() => {
      this.cursorTimer = undefined
      if (!this.vector || this.client?.readyState !== WebSocket.OPEN) return
      const active = editor?.getModel() === this.d.model
      const s = active ? editor?.getSelection() : null
      this.client.send(
        JSON.stringify({
          type: 'cursor',
          active,
          anchor: s ? this.d.model.getOffsetAt(s.getSelectionStart()) : 0,
          head: s ? this.d.model.getOffsetAt(s.getPosition()) : 0,
        }),
      )
    }, 120)
  }
  private mark() {
    if (this.d.model.isDisposed()) return
    const model = this.d.model
    const focus = this.peers.find((p) => p.id === this.following)
    if (!focus) this.following = undefined
    else if (editor?.getModel() === model)
      editor.revealPositionInCenterIfOutsideViewport(model.getPositionAt(focus.head))
    this.decorations = model.deltaDecorations(
      this.decorations,
      this.peers.flatMap((p) => {
        const a = model.getPositionAt(Math.min(p.head, p.anchor)),
          b = model.getPositionAt(Math.max(p.head, p.anchor)),
          pos = model.getPositionAt(p.head)
        const color = Number.parseInt(p.id.slice(0, 4), 16) % 6
        return [
          { range: m.Range.fromPositions(a, b), options: { className: 'peerSelection' + color } },
          {
            range: m.Range.fromPositions(pos),
            options: { beforeContentClassName: 'peerCursor' + color, hoverMessage: { value: p.name } },
          },
        ]
      }),
    )
  }
  dispose() {
    this.disposed = true
    window.removeEventListener('online', this.online)
    clearTimeout(this.timer)
    clearTimeout(this.flushTimer)
    clearTimeout(this.cursorTimer)
    this.client?.close()
    this.subscriptions.forEach((s) => s.dispose())
    this.undoer.destroy()
    this.y.destroy()
  }
}
