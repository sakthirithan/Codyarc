import { sharing } from './members.js'
import { workspaces } from './workspaces.js'
import { createHash, randomBytes } from 'node:crypto'
import { Router, type Request } from 'express'
import { hash, verify } from 'argon2'
import { z } from 'zod'
import { admit, requestSchema, confirmSchema } from './registration.js'
import type { Database } from './database.js'
import { json } from 'express'

// Retain a coarse description only. This untrusted hint is never used for authorization.
function deviceLabel(agent = '') {
  const browser = /Edg(A|iOS)?\//.test(agent)
    ? 'Edge'
    : /Firefox|FxiOS/.test(agent)
      ? 'Firefox'
      : /Chrome|CriOS/.test(agent)
        ? 'Chrome'
        : /Safari/.test(agent)
          ? 'Safari'
          : 'Browser'
  const platform = /iPhone|iPad/.test(agent)
    ? 'iOS'
    : /Android/.test(agent)
      ? 'Android'
      : /Windows/.test(agent)
        ? 'Windows'
        : /Macintosh/.test(agent)
          ? 'macOS'
          : /Linux/.test(agent)
            ? 'Linux'
            : ''
  return platform ? browser + ' on ' + platform : browser
}

const profileEdit = confirmSchema.pick({ displayName: true }).extend({ previous: z.string().max(80) })
const login = requestSchema.extend({ password: z.string().min(1).max(128) })
const token = () => randomBytes(32).toString('base64url')
const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const profile = { id: true, displayName: true, email: true }
const age = 7 * 24 * 60 * 60 * 1000
let fallback: Promise<string> | undefined
export function sessionKey(cookie: string | undefined, origin: string) {
  const name = origin.startsWith('https:') ? '__Host-codyarc' : 'codyarc'
  const value = cookie
    ?.split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(name + '='))
    ?.slice(name.length + 1)
  return value && /^[\w-]{43}$/.test(value) ? digest(value) : undefined
}
export function accounts(db: Database, origin: string) {
  const api = Router()
  const secure = origin.startsWith('https:')
  const name = secure ? '__Host-codyarc' : 'codyarc'
  const options = { httpOnly: true, secure, sameSite: 'strict' as const, path: '/' }
  const read = (req: Request) => sessionKey(req.get('cookie'), origin)
  api.use((req, res, next) => {
    if (req.method !== 'GET') {
      if (req.get('Origin') !== origin || req.get('Sec-Fetch-Site') === 'cross-site')
        return res.status(403).json({ error: 'origin_denied' })
      if (!req.is('application/json')) return res.status(415).json({ error: 'json_required' })
    }
    next()
  })
  let pending = 0
  api.post('/auth/login', json({ limit: '4kb', inflate: false }), async (req, res) => {
    const body = login.safeParse(req.body)
    if (!body.success) return res.status(400).json({ error: 'invalid_body' })
    const { email, password } = body.data
    if (
      !(await admit(db, 'login-ip', req.ip ?? 'unknown', 60)) ||
      !(await admit(db, 'login-address', email, 12))
    )
      return res.status(429).json({ error: 'rate_limited' })
    if (pending >= 4) return res.status(503).json({ error: 'temporarily_unavailable' })
    pending++
    try {
      const user = await db.user.findUnique({
        where: { email },
        select: { ...profile, passwordHash: true },
      })
      fallback ??= hash(token(), { memoryCost: 65536, timeCost: 3, parallelism: 1 })
      const ok = await verify(user?.passwordHash ?? (await fallback), password)
      if (!ok || !user) return res.status(401).json({ error: 'invalid_credentials' })
      const raw = token(),
        csrf = token(),
        previous = read(req)
      const created = await db.$transaction(async (tx) => {
        // Serialize login with credential rotation, including a reset during Argon2 verification.
        const locked = await tx.$queryRaw<
          { passwordHash: string }[]
        >`SELECT "passwordHash" FROM "User" WHERE "id" = ${user.id}::uuid FOR UPDATE`
        if (locked[0]?.passwordHash !== user.passwordHash) return false
        if (previous) await tx.session.deleteMany({ where: { digest: previous } })
        await tx.session.create({
          data: {
            digest: digest(raw),
            device: deviceLabel(req.get('User-Agent')),
            csrf,
            userId: user.id,
            expiresAt: new Date(Date.now() + age),
          },
        })
        return true
      })
      if (!created) return res.status(401).json({ error: 'invalid_credentials' })
      res.cookie(name, raw, { ...options, maxAge: age })
      res.json({ user: { id: user.id, displayName: user.displayName, email: user.email }, csrf })
    } finally {
      pending--
    }
  })
  api.use(async (req, res, next) => {
    const key = read(req)
    const session = key
      ? await db.session.findUnique({ where: { digest: key }, include: { user: { select: profile } } })
      : null
    if (!session || session.expiresAt <= new Date()) return res.status(401).json({ error: 'signed_out' })
    if (req.method !== 'GET' && req.get('X-CSRF-Token') !== session.csrf)
      return res.status(403).json({ error: 'csrf' })
    res.locals.userId = session.userId
    res.locals.session = session
    next()
  })
  api.get('/auth/session', (_req, res) => {
    const { user, csrf } = res.locals.session
    res.json({ user, csrf })
  })
  api.get('/account/profile', async (_req, res) => {
    const userId = res.locals.userId
    const [user, storage] = await db.$transaction(
      [
        db.user.findUniqueOrThrow({
          where: { id: userId },
          select: { displayName: true, emailVerifiedAt: true, _count: { select: { workspaces: true } } },
        }),
        db.entry.aggregate({ where: { workspace: { ownerId: userId } }, _sum: { bytes: true } }),
      ],
      { isolationLevel: 'RepeatableRead' },
    )
    res.json({
      displayName: user.displayName,
      verified: Boolean(user.emailVerifiedAt),
      projects: user._count.workspaces,
      bytes: storage._sum.bytes ?? 0,
    })
  })
  api.post('/account/profile', json({ limit: '2kb', inflate: false }), async (req, res) => {
    const input = profileEdit.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'invalid_profile' })
    const { displayName, previous } = input.data
    const result = await db.user.updateMany({
      where: { id: res.locals.userId, displayName: previous },
      data: { displayName },
    })
    if (!result.count) return res.status(409).json({ error: 'conflict' })
    res.json({ displayName })
  })
  api.get('/auth/sessions', async (_req, res) => {
    const rows = await db.session.findMany({
      where: { userId: res.locals.userId, expiresAt: { gt: new Date() } },
      select: { publicId: true, device: true, expiresAt: true },
      orderBy: { expiresAt: 'desc' },
    })
    res.json(
      rows.map(({ publicId, device, expiresAt }) => ({
        id: publicId,
        device,
        expiresAt,
        current: publicId === res.locals.session.publicId,
      })),
    )
  })
  api.post('/auth/sessions/revoke', json({ limit: '1kb', inflate: false }), async (req, res) => {
    const parsed = z.strictObject({ id: z.uuid() }).safeParse(req.body)
    if (!parsed.success || parsed.data.id === res.locals.session.publicId)
      return res.status(400).json({ error: 'invalid_session' })
    const deleted = await db.session.deleteMany({
      where: { userId: res.locals.userId, publicId: parsed.data.id, expiresAt: { gt: new Date() } },
    })
    if (!deleted.count) return res.status(404).json({ error: 'not_found' })
    res.sendStatus(204)
  })
  api.post('/auth/logout', json({ limit: '1kb' }), async (req, res) => {
    await db.session.deleteMany({
      where:
        req.body?.all === true ? { userId: res.locals.userId } : { digest: res.locals.session.digest },
    })
    res.clearCookie(name, options).sendStatus(204)
  })
  api.use('/sharing', sharing(db))
  api.use('/workspaces', workspaces(db))
  return api
}
