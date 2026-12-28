import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import * as Y from 'yjs'
import { exchange, Refused } from '../src/replica.js'
import { fixture } from './fixture.js'

test('idempotent updates, snapshot replay, stale generations and revoked sessions', async (t) => {
  const { db, email, close } = await fixture('http://127.0.0.1:5173')
  t.after(close)
  const user = await db.user.create({
    data: { email, emailVerifiedAt: new Date(), displayName: 'Sync', passwordHash: 'disabled' },
  })
  const session = await db.session.create({
    data: {
      userId: user.id,
      digest: randomBytes(32).toString('hex'),
      csrf: randomBytes(32).toString('hex'),
      expiresAt: new Date(Date.now() + 60000),
    },
  })
  const workspace = await db.workspace.create({
    data: {
      ownerId: user.id,
      name: 'Replica',
      live: true,
      entries: { create: { path: 'sample.md', text: 'A', bytes: 1, dir: false } },
    },
    include: { entries: true },
  })
  const file = workspace.entries[0].id
  const binding = {
    workspace: workspace.id,
    file,
    user: user.id,
    session: session.digest,
    csrf: session.csrf,
  }
  const initial = await exchange(db, binding, -1)
  const load = (state: string) => {
    const y = new Y.Doc()
    Y.applyUpdate(y, Buffer.from(state, 'base64'))
    return y
  }
  const left = load(initial.patch!.update)
  const right = load(initial.patch!.update)
  const start = Y.encodeStateVector(left)
  left.getText('source').insert(1, 'B')
  right.getText('source').insert(1, 'C')
  const first = Y.encodeStateAsUpdate(left, start)
  const second = Y.encodeStateAsUpdate(right, start)
  const submit = (change: Uint8Array) => exchange(db, binding, -1, undefined, change)
  await Promise.all([submit(first), submit(second)])
  const same = await submit(first)
  assert.equal(same.changed, false)
  assert.equal(same.info.revision, 3)
  Y.applyUpdate(left, second)
  Y.applyUpdate(right, first)
  assert.equal(left.getText('source').toString(), right.getText('source').toString())
  const doc = load(same.patch!.update)
  const text = doc.getText('source')
  assert.equal(text.toString(), left.getText('source').toString())
  for (let i = 0; i < 34; i++) {
    const vector = Y.encodeStateVector(doc)
    if (i === 5) text.delete(0, 1)
    else text.insert(text.length, 'Δ')
    await submit(Y.encodeStateAsUpdate(doc, vector))
  }
  const stored = await db.entry.findUniqueOrThrow({ where: { id: file }, include: { edits: true } })
  assert.equal(stored.edits.length, 4)
  assert.equal(stored.snapshotRevision, 33)
  assert.equal(stored.text, text.toString())
  const restored = load((await exchange(db, binding, -1)).patch!.update)
  assert.equal(restored.getText('source').toString(), text.toString())
  assert.deepEqual(Y.encodeStateVector(restored), Y.encodeStateVector(doc))
  await db.entry.delete({ where: { id: file } })
  const replacement = await db.entry.create({
    data: { workspaceId: workspace.id, path: 'sample.md', dir: false },
  })
  await assert.rejects(submit(first), (e) => e instanceof Refused && e.code === 4404)
  await db.session.delete({ where: { digest: session.digest } })
  await assert.rejects(
    exchange(db, { ...binding, file: replacement.id }, -1),
    (e) => e instanceof Refused && e.code === 4401,
  )
})
