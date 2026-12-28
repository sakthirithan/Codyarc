import { createHash, randomBytes } from 'node:crypto'
import { argon2id, hash } from 'argon2'
import { z } from 'zod'
import type { Database } from './database.js'

const email = z.string().trim().max(254).toLowerCase().pipe(z.email())
export const requestSchema = z.strictObject({ email })
export const confirmSchema = z.strictObject({
  email,
  code: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{43}$/),
  displayName: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine((s) => !/[\p{Cc}\p{Cf}]/u.test(s)),
  password: z
    .string()
    .max(128)
    .refine((s) => Array.from(s.trim()).length >= 15 && new Set(s).size >= 5),
})
export const recoverySchema = confirmSchema.omit({ displayName: true })
export type SendCode = (address: string, code: string, purpose?: 'reset') => Promise<void>
const digest = (...parts: string[]) => createHash('sha256').update(JSON.stringify(parts)).digest('hex')

// Atomic across API instances. The first request starts a 15 minute window.
export async function admit(db: Database, scope: string, id: string, limit: number) {
  const key = digest(scope, id)
  const rows = await db.$queryRaw<{ count: number }[]>`
INSERT INTO "RegistrationLimit" ("key", "count", "expiresAt")
VALUES (${key},1,CURRENT_TIMESTAMP + interval '15 minutes')
ON CONFLICT ("key") DO UPDATE SET
 "count" = CASE WHEN "RegistrationLimit"."expiresAt" <= CURRENT_TIMESTAMP THEN 1 ELSE "RegistrationLimit"."count"+1 END,
 "expiresAt" = CASE WHEN "RegistrationLimit"."expiresAt" <= CURRENT_TIMESTAMP THEN EXCLUDED."expiresAt" ELSE "RegistrationLimit"."expiresAt" END
RETURNING "count"`
  return rows[0].count <= limit
}
export async function issue(db: Database, send: SendCode, address: string, purpose?: 'reset') {
  if (!(await admit(db, purpose ?? 'mail', address, 3))) return
  const user = purpose
    ? await db.user.findUnique({ where: { email: address }, select: { id: true, passwordHash: true } })
    : null
  if (purpose && !user) return
  const code = randomBytes(32).toString('base64url')
  const key = user
    ? digest('reset', user.id, address, user.passwordHash, code)
    : digest('registration', address, code)
  await db.registration.create({ data: { digest: key, expiresAt: new Date(Date.now() + 15 * 60_000) } })
  try {
    await send(address, code, purpose)
  } catch (err) {
    await db.registration.deleteMany({ where: { digest: key } })
    throw err
  }
}
export function hashPassword(password: string) {
  return hash(password, { type: argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 })
}

export async function recover(db: Database, { email, code, password }: z.infer<typeof recoverySchema>) {
  const user = await db.user.findUnique({ where: { email }, select: { id: true, passwordHash: true } })
  if (!user) return false
  // Bind all challenges to the current credential. A completed reset invalidates sibling codes.
  const key = digest('reset', user.id, email, user.passwordHash, code)
  const record = await db.registration.findUnique({ where: { digest: key } })
  if (!record || record.expiresAt.getTime() <= Date.now()) return false
  const passwordHash = await hashPassword(password)
  return db.$transaction(async (tx) => {
    const used = await tx.registration.deleteMany({
      where: { digest: key, expiresAt: { gt: new Date() } },
    })
    if (used.count !== 1) return false
    const changed = await tx.user.updateMany({
      where: { id: user.id, email, passwordHash: user.passwordHash },
      data: { passwordHash },
    })
    if (changed.count !== 1) return false
    await tx.session.deleteMany({ where: { userId: user.id } })
    return true
  })
}

export async function complete(db: Database, input: z.infer<typeof confirmSchema>) {
  const { email, displayName, password, code } = input
  const key = digest('registration', email, code)
  const record = await db.registration.findUnique({ where: { digest: key } })
  if (!record || record.expiresAt.getTime() <= Date.now()) return false
  // Keep expensive work outside the transaction and recheck expiry at consumption.
  const passwordHash = await hashPassword(password)
  return db.$transaction(async (tx) => {
    const used = await tx.registration.deleteMany({
      where: { digest: key, expiresAt: { gt: new Date() } },
    })
    if (used.count !== 1) return false
    const created = await tx.user.createMany({
      data: [{ email, displayName, passwordHash, emailVerifiedAt: new Date() }],
      skipDuplicates: true,
    })
    return created.count === 1
  })
}
export async function expire(db: Database) {
  const expiresAt = { lte: new Date() }
  await db.$transaction([
    db.registration.deleteMany({ where: { expiresAt } }),
    db.registrationLimit.deleteMany({ where: { expiresAt } }),
    db.session.deleteMany({ where: { expiresAt } }),
    db.invitation.deleteMany({ where: { expiresAt } }),
  ])
}
