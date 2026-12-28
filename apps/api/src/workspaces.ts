import { access } from './members.js'
import { Router, json } from 'express'
import { z } from 'zod'
import type { Database } from './database.js'

const valid = (name: string) =>
  name.length > 0 &&
  name.length <= 128 &&
  name === name.trim() &&
  !/[<>:"\\|?*\p{Cc}\p{Cf}\p{Cs}]|[.]$/u.test(name) &&
  !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)
const path = z
  .string()
  .min(1)
  .max(512)
  .refine((s) => s.split('/').every(valid) && s.split('/').length <= 32 && s === s.normalize('NFC'))
const parent = (s: string) => s.slice(0, Math.max(0, s.lastIndexOf('/')))
const name = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine((s) => valid(s) && !s.includes('/'))
const operation = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('list'), path: z.union([path, z.literal('')]) }),
  z.strictObject({ op: z.literal('read'), path }),
  z.strictObject({ op: z.literal('snapshot') }),
  z.strictObject({ op: z.literal('status') }),
  z.strictObject({ op: z.literal('create'), path, dir: z.boolean() }),
  z.strictObject({
    op: z.literal('write'),
    path,
    id: z.uuid(),
    revision: z.number().int().positive(),
    text: z.string().refine((s) => !s.includes('\0') && !/\p{Cs}/u.test(s)),
  }),
  z.strictObject({
    op: z.literal('remove'),
    id: z.uuid().optional(),
    tree: z.number().int().optional(),
    path,
  }),
  z.strictObject({
    op: z.literal('transfer'),
    id: z.uuid().optional(),
    tree: z.number().int().optional(),
    path,
    to: path,
    move: z.boolean(),
  }),
  z.strictObject({ op: z.literal('rename'), name }),
  z.strictObject({ op: z.literal('delete'), name }),
])
const sizeLimit = 10 * 1024 * 1024
function fail(status: number) {
  return {
    status,
    body: { error: status === 404 ? 'not_found' : status === 413 ? 'quota' : 'conflict' },
  }
}
function ok(body: object) {
  return { status: 200, body }
}
const info = { live: true, id: true, name: true, updatedAt: true }
export function workspaces(db: Database) {
  const api = Router()
  api.get('/', async (_req, res) => {
    const list = await db.workspace.findMany({
      where: {
        OR: [{ ownerId: res.locals.userId }, { members: { some: { userId: res.locals.userId } } }],
      },
      select: {
        ...info,
        ownerId: true,
        members: { where: { userId: res.locals.userId }, select: { role: true } },
        _count: { select: { entries: true } },
      },
      orderBy: { updatedAt: 'desc' },
    })
    res.json(
      list.map(({ ownerId, members, ...item }) => ({
        ...item,
        role: ownerId === res.locals.userId ? 'owner' : members[0]?.role,
      })),
    )
  })
  api.post('/', json({ limit: '1kb' }), async (req, res) => {
    const body = z.strictObject({ name }).safeParse(req.body)
    if (!body.success) return res.status(400).json({ error: 'invalid_name' })
    const ownerId: string = res.locals.userId
    const result = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${ownerId}::uuid FOR UPDATE`
      if ((await tx.workspace.count({ where: { ownerId } })) >= 25) return fail(413)
      if (await tx.workspace.findFirst({ where: { ownerId, name: body.data.name } })) return fail(409)
      return ok(await tx.workspace.create({ data: { ownerId, name: body.data.name }, select: info }))
    })
    res.status(result.status === 200 ? 201 : result.status).json(result.body)
  })
  api.post('/:id', json({ limit: '6mb', inflate: false }), async (req, res) => {
    const parsed = operation.safeParse(req.body)
    if (!parsed.success || !z.uuid().safeParse(req.params.id).success)
      return res.status(400).json({ error: 'invalid_operation' })
    const op = parsed.data,
      workspaceId = req.params.id,
      ownerId: string = res.locals.userId
    const result = await db.$transaction(async (tx) => {
      const project = await access(tx, workspaceId, ownerId)
      if (!project) return fail(404)
      if (op.op === 'status')
        return ok({
          tree: project.treeRevision,
          role: project.role,
          name: project.name,
          live: project.live,
        })
      if (project.role !== 'owner' && ['delete', 'rename', 'snapshot'].includes(op.op)) return fail(404)
      if (project.role === 'viewer' && !['read', 'list'].includes(op.op)) return fail(404)
      if (project.live && op.op === 'write') return fail(409)
      if (op.op === 'snapshot') {
        const entries = await tx.entry.findMany({
          where: { workspaceId },
          select: { path: true, dir: true, text: true },
          orderBy: { path: 'asc' },
        })
        return ok({ entries })
      }
      if (op.op === 'delete') {
        if (op.name !== project.name) return fail(409)
        await tx.workspace.delete({ where: { id: workspaceId } })
        return ok({})
      }
      if (op.op === 'rename') {
        if (
          await tx.workspace.findFirst({ where: { ownerId, name: op.name, id: { not: workspaceId } } })
        )
          return fail(409)
        return ok(
          await tx.workspace.update({
            where: { id: workspaceId },
            data: { name: op.name },
            select: info,
          }),
        )
      }
      const where = { workspaceId }
      const key = { workspaceId_path: { workspaceId, path: op.path } }
      if (op.op === 'read') {
        const entry = await tx.entry.findUnique({
          where: key,
          select: { id: true, text: true, revision: true, dir: true },
        })
        return ok({ entry, live: project.live, role: project.role })
      }
      const items = await tx.entry.findMany({
        where,
        select: { id: true, path: true, dir: true, bytes: true, revision: true },
      })
      const existing = items.find((x) => x.path === op.path)
      if (op.op === 'list') {
        if (op.path && !existing?.dir) return fail(404)
        return ok({
          entries: items
            .filter((e) => parent(e.path) === op.path)
            .map(({ id, path, dir }) =>
              project.live ? { id, path, dir, tree: project.treeRevision } : { path, dir },
            ),
        })
      }
      if (
        project.live &&
        (op.op === 'remove' || op.op === 'transfer') &&
        (op.id !== existing?.id || op.tree !== project.treeRevision)
      )
        return fail(409)
      const bytes = items.reduce((n, x) => n + x.bytes, 0)
      let response = ok({})
      if (op.op === 'write') {
        if (!existing || existing.dir || existing.id !== op.id || existing.revision !== op.revision)
          return fail(409)
        const size = Buffer.byteLength(op.text)
        if (size > 1048576 || bytes - existing.bytes + size > sizeLimit) return fail(413)
        await tx.entry.update({
          where: key,
          data: { text: op.text, bytes: size, revision: { increment: 1 } },
        })
        response = ok({ revision: existing.revision + 1 })
      } else if (op.op === 'remove') {
        if (!existing) return fail(404)
        const ids = items
          .filter((x) => x.path === op.path || x.path.startsWith(op.path + '/'))
          .map((x) => x.id)
        await tx.entry.deleteMany({ where: { workspaceId, id: { in: ids } } })
      } else {
        const target = op.op === 'create' ? op.path : op.to
        if (
          (parent(target) && !items.some((x) => x.dir && x.path === parent(target))) ||
          items.some((x) => x.path.toLowerCase() === target.toLowerCase())
        )
          return fail(409)
        if (op.op === 'create') {
          if (items.length >= 1000) return fail(413)
          await tx.entry.create({ data: { workspaceId, path: target, dir: op.dir } })
        } else {
          if (!existing || target.startsWith(op.path + '/')) return fail(409)
          const group = items.filter((x) => x.path === op.path || x.path.startsWith(op.path + '/'))
          const rename = (p: string) => target + p.slice(op.path.length)
          if (!group.every((x) => path.safeParse(rename(x.path)).success)) return fail(409)
          if (op.move) {
            await tx.$executeRaw`UPDATE "Entry" SET "path"=${target} || substr("path",char_length(${op.path}::text)+1) WHERE "workspaceId"=${workspaceId}::uuid AND ("path"=${op.path} OR starts_with("path",${op.path + '/'}))`
          } else {
            if (
              group.length + items.length > 1000 ||
              bytes + group.reduce((n, x) => n + x.bytes, 0) > sizeLimit
            )
              return fail(413)
            const files = await tx.entry.findMany({
              where: { workspaceId, id: { in: group.map((x) => x.id) } },
            })
            await tx.entry.createMany({
              data: files.map((x) => ({
                workspaceId,
                path: rename(x.path),
                bytes: x.bytes,
                dir: x.dir,
                text: x.text,
              })),
            })
          }
        }
      }
      await tx.workspace.update({
        where: { id: workspaceId },
        data: { updatedAt: new Date(), treeRevision: { increment: 1 } },
      })
      return response
    })
    res.status(result.status).json(result.body)
  })
  return api
}
