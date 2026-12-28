import * as Y from 'yjs'
import type { Database } from './database.js'
import { access } from './members.js'

export class Refused extends Error {
  constructor(readonly code: number) {
    super('Document unavailable')
  }
}
export type Binding = { workspace: string; file: string; user: string; session: string; csrf: string }
const limit = 1024 * 1024
const b64 = (a: Uint8Array) => Buffer.from(a).toString('base64')
export async function exchange(
  db: Database,
  b: Binding,
  previous: number,
  vector?: Uint8Array,
  change?: Uint8Array,
) {
  return db.$transaction(async (tx) => {
    const project = await access(tx, b.workspace, b.user)
    if (!project?.live) throw new Refused(4403)
    const identity = await tx.session.findFirst({
      where: { userId: b.user, digest: b.session, csrf: b.csrf, expiresAt: { gt: new Date() } },
      select: { user: { select: { displayName: true } } },
    })
    if (!identity) throw new Refused(4401)
    if (change && project.role === 'viewer') throw new Refused(4403)
    const where = { id: b.file, workspaceId: b.workspace, dir: false }
    const meta = await tx.entry.findFirst({ where, select: { revision: true, path: true } })
    if (!meta) throw new Refused(4404)
    const info = {
      revision: meta.revision,
      path: meta.path,
      name: identity.user.displayName,
      role: project.role,
      tree: project.treeRevision,
    }
    if (!change && previous === meta.revision) return { info, patch: null, changed: false }
    const entry = await tx.entry.findFirstOrThrow({
      where,
      include: { edits: { orderBy: { revision: 'asc' } } },
    })
    const doc = new Y.Doc()
    try {
      const text = doc.getText('source')
      const bom = entry.text.startsWith('\uFEFF') ? '\uFEFF' : ''
      if (entry.snapshot) {
        Y.applyUpdate(doc, entry.snapshot)
        for (const edit of entry.edits) Y.applyUpdate(doc, edit.data)
      } else {
        text.insert(0, entry.text.slice(bom.length).replace(/\r\n?/g, '\n'))
        await tx.entry.update({
          where: { id: b.file },
          data: { snapshot: Buffer.from(Y.encodeStateAsUpdate(doc)), snapshotRevision: entry.revision },
        })
      }
      let changed = false
      if (change) {
        const before = Buffer.from(Y.encodeStateAsUpdate(doc))
        try {
          Y.applyUpdate(doc, change)
        } catch {
          throw new Refused(4400)
        }
        if (
          doc.share.size !== 1 ||
          doc.store.pendingStructs ||
          doc.store.pendingDs ||
          text
            .toDelta()
            .some(
              (d: { insert: unknown; attributes?: unknown }) =>
                typeof d.insert !== 'string' || d.attributes,
            )
        )
          throw new Refused(4400)
        const state = Buffer.from(Y.encodeStateAsUpdate(doc))
        if (!before.equals(state)) {
          const next = bom + text.toString().replace(/\n/g, entry.text.includes('\r\n') ? '\r\n' : '\n')
          const bytes = Buffer.byteLength(next)
          if (
            bytes > limit ||
            state.length > 3 * limit ||
            next.includes('\0') ||
            text.toString().includes('\r')
          )
            throw new Refused(4409)
          const total = await tx.entry.aggregate({
            where: { workspaceId: b.workspace },
            _sum: { bytes: true },
          })
          if ((total._sum.bytes ?? 0) - entry.bytes + bytes > 10 * limit) throw new Refused(4409)
          const revision = ++info.revision
          const compact = entry.edits.length >= 31 || change.length > 65536
          await tx.entry.update({
            where: { id: b.file },
            data: {
              text: next,
              bytes,
              revision,
              ...(compact ? { snapshot: state, snapshotRevision: revision } : {}),
            },
          })
          if (compact) await tx.edit.deleteMany({ where: { entryId: b.file } })
          else await tx.edit.create({ data: { entryId: b.file, revision, data: Buffer.from(change) } })
          await tx.workspace.update({ where: { id: b.workspace }, data: { updatedAt: new Date() } })
          changed = true
        }
      }
      let update
      try {
        update = Y.encodeStateAsUpdate(doc, vector)
      } catch {
        throw new Refused(4400)
      }
      return { info, changed, patch: { update: b64(update), vector: b64(Y.encodeStateVector(doc)) } }
    } finally {
      doc.destroy()
    }
  })
}
