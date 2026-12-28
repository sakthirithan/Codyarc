import { createHash, randomBytes } from 'node:crypto'
import { Router, json } from 'express'
import { z } from 'zod'
import type { Prisma } from '../generated/prisma/client.js'
import type { Database } from './database.js'
import { admit } from './registration.js'

const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const role = z.enum(['editor', 'viewer'])
const manage = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('list') }),
  z.strictObject({ op: z.literal('invite'), role, email: z.email().max(254).optional() }),
  z.strictObject({ op: z.literal('revoke'), id: z.uuid() }),
  z.strictObject({ op: z.literal('role'), id: z.uuid(), role }),
  z.strictObject({ op: z.literal('remove'), id: z.uuid() }),
  z.strictObject({ op: z.literal('handover'), id: z.uuid(), name: z.string() }),
  z.strictObject({ op: z.literal('leave') }),
])
const respond = z
  .strictObject({
    accept: z.boolean(),
    code: z
      .string()
      .regex(/^[\w-]{43}$/)
      .optional(),
    id: z.uuid().optional(),
  })
  .refine((x) => Boolean(x.code) !== Boolean(x.id))

export async function access(tx: Prisma.TransactionClient, w: string, u: string) {
  const [project] = await tx.$queryRaw<
    { ownerId: string; name: string; live: boolean; treeRevision: number }[]
  >`SELECT "name","ownerId","live","treeRevision" FROM "Workspace" WHERE "id"=${w}::uuid FOR UPDATE`
  if (!project) return null
  const role =
    project.ownerId === u
      ? 'owner'
      : (await tx.member.findUnique({ where: { workspaceId_userId: { workspaceId: w, userId: u } } }))
          ?.role
  return role ? { ...project, role } : null
}
const denied = { status: 404, body: { error: 'not_found' } }
const invalid = { status: 409, body: { error: 'conflict' } }
const ok = (body: object = {}) => ({ status: 200, body })
export function sharing(db: Database) {
  const api = Router()
  api.use(json({ limit: '4kb', inflate: false }))
  api.get('/', async (_req, res) => {
    const email = res.locals.session.user.email
    res.json(
      await db.invitation.findMany({
        where: { email, expiresAt: { gt: new Date() } },
        select: {
          id: true,
          role: true,
          workspace: { select: { name: true, owner: { select: { displayName: true } } } },
        },
        take: 100,
      }),
    )
  })
  api.post('/respond', async (req, res) => {
    const data = respond.safeParse(req.body)
    if (!data.success) return res.sendStatus(400)
    const userId: string = res.locals.userId,
      email: string = res.locals.session.user.email
    if (!(await admit(db, 'redeem', userId, 60))) return res.sendStatus(429)
    const { id, accept, code } = data.data
    const result = await db.$transaction(async (tx) => {
      const invite = await tx.invitation.findFirst({
        where: code ? { digest: hash(code) } : { id, email },
      })
      if (!invite || (invite.email && invite.email !== email)) return denied
      const { workspaceId, role } = invite
      const existing = await access(tx, workspaceId, userId)
      if (existing && accept) return invalid
      const used = await tx.invitation.deleteMany({
        where: { id: invite.id, expiresAt: { gt: new Date() } },
      })
      if (!used.count) return denied
      if (accept) await tx.member.create({ data: { workspaceId, userId, role } })
      return ok({ workspaceId })
    })
    res.status(result.status).json(result.body)
  })
  api.post('/:id', async (req, res) => {
    const { id: workspaceId } = req.params,
      userId: string = res.locals.userId
    const parsed = manage.safeParse(req.body)
    if (!z.uuid().safeParse(workspaceId).success || !parsed.success) return res.sendStatus(400)
    const action = parsed.data
    const result = await db.$transaction(async (tx) => {
      const project = await access(tx, workspaceId, userId)
      if (!project) return denied
      const owner = project.role === 'owner'
      if (action.op === 'list') {
        const select = { id: true, displayName: true }
        const members = await tx.member.findMany({
          where: { workspaceId },
          select: { user: { select }, role: true },
        })
        const user = await tx.user.findUniqueOrThrow({ where: { id: project.ownerId }, select })
        const pending = owner
          ? await tx.invitation.findMany({
              where: { workspaceId, expiresAt: { gt: new Date() } },
              select: { id: true, email: true, role: true, expiresAt: true },
            })
          : []
        return ok({ members: [{ user, role: 'owner' }, ...members], pending, role: project.role })
      }
      if (!owner && action.op === 'leave') {
        await tx.member.deleteMany({ where: { workspaceId, userId } })
        return ok()
      }
      if (!owner || action.op === 'leave') return denied
      if (action.op === 'invite') {
        if ((await tx.invitation.count({ where: { workspaceId, expiresAt: { gt: new Date() } } })) >= 50)
          return invalid
        if (!project.live)
          await tx.workspace.update({ where: { id: workspaceId }, data: { live: true } })
        const code = randomBytes(32).toString('base64url')
        await tx.invitation.create({
          data: {
            workspaceId,
            digest: hash(code),
            role: action.role,
            email: action.email?.toLowerCase(),
            expiresAt: new Date(Date.now() + 48 * 3600000),
          },
        })
        return ok({ code })
      }
      if (action.op === 'revoke') {
        await tx.invitation.deleteMany({ where: { workspaceId, id: action.id } })
        return ok()
      }
      const target = { workspaceId, userId: action.id }
      if (!(await tx.member.findFirst({ where: target }))) return denied
      if (action.op === 'role')
        await tx.member.updateMany({ where: target, data: { role: action.role } })
      else if (action.op === 'remove') await tx.member.deleteMany({ where: target })
      else {
        if (project.name !== action.name) return invalid
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${action.id}::uuid FOR UPDATE`
        if (
          (await tx.workspace.count({ where: { ownerId: action.id } })) >= 25 ||
          (await tx.workspace.findFirst({ where: { ownerId: action.id, name: project.name } }))
        )
          return invalid
        await tx.member.deleteMany({ where: target })
        await tx.member.create({ data: { workspaceId, userId, role: 'editor' } })
        await tx.invitation.deleteMany({ where: { workspaceId } })
        await tx.workspace.update({ where: { id: workspaceId }, data: { ownerId: action.id } })
      }
      return ok()
    })
    res.status(result.status).json(result.body)
  })
  return api
}
