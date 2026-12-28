import { accounts } from './sessions.js'
import { randomUUID } from 'node:crypto'
import express, { type ErrorRequestHandler } from 'express'
import helmet from 'helmet'
import type { Logger } from 'pino'
import type { Database } from './database.js'
import {
  admit,
  recover,
  recoverySchema,
  complete,
  confirmSchema,
  issue,
  requestSchema,
  type SendCode,
} from './registration.js'

export function createApp(db: Database, origin: string, send: SendCode, log: Logger) {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet())
  app.use((req, res, next) => {
    const id = randomUUID()
    res.set({ 'Cache-Control': 'no-store', 'X-Request-ID': id })
    res.on('finish', () =>
      log.info({ requestId: id, status: res.statusCode, method: req.method }, 'API request'),
    )
    next()
  })
  app.get('/api/v1/health/live', (_req, res) => {
    res.json({ status: 'live' })
  })
  app.get('/api/v1/health/ready', async (_req, res) => {
    await db.user.findFirst({ select: { id: true } })
    res.json({ status: 'ready' })
  })
  const base = '/api/v1/auth/registration'
  const reset = '/api/v1/auth/password-reset'
  app.use(
    [base, reset],
    async (req, res, next) => {
      if (req.get('Origin') !== origin || req.get('Sec-Fetch-Site') === 'cross-site')
        return res.status(403).json({ error: 'origin_denied' })
      if (!req.is('application/json')) return res.status(415).json({ error: 'json_required' })
      if (!(await admit(db, req.baseUrl === reset ? 'reset-ip' : 'ip', req.ip ?? 'unknown', 30)))
        return res.status(429).set('Retry-After', '900').json({ error: 'rate_limited' })
      next()
    },
    express.json({ limit: '4kb', inflate: false }),
  )
  app.post(base, async (req, res) => {
    const body = requestSchema.safeParse(req.body)
    if (!body.success) return res.status(400).json({ error: 'invalid_email' })
    await issue(db, send, body.data.email)
    res.status(202).json({ status: 'requested' })
  })
  let hashing = 0
  let sending = 0
  app.post(reset, async (req, res) => {
    const body = requestSchema.safeParse(req.body)
    if (!body.success) return res.status(400).json({ error: 'invalid_email' })
    if (sending >= 12) return res.status(503).json({ error: 'temporarily_unavailable' })
    // Respond before lookup or SMTP, with the same response for every valid address.
    sending++
    res.status(202).json({ status: 'requested' })
    try {
      await issue(db, send, body.data.email, 'reset')
    } catch {
      log.warn('Password reset delivery failed')
    } finally {
      sending--
    }
  })
  app.post(reset + '/confirm', async (req, res) => {
    const body = recoverySchema.safeParse(req.body)
    if (!body.success) return res.status(400).json({ error: 'invalid_reset' })
    if (hashing >= 4) return res.status(503).json({ error: 'temporarily_unavailable' })
    hashing++
    try {
      if (!(await recover(db, body.data))) return res.status(400).json({ error: 'invalid_reset' })
      res.status(200).json({ status: 'reset' })
    } finally {
      hashing--
    }
  })
  app.post(base + '/confirm', async (req, res) => {
    const body = confirmSchema.safeParse(req.body)
    if (!body.success) return res.status(400).json({ error: 'invalid_registration' })
    if (hashing >= 4) return res.status(503).json({ error: 'temporarily_unavailable' })
    hashing++
    try {
      if (!(await complete(db, body.data)))
        return res.status(400).json({ error: 'invalid_registration' })
      res.status(201).json({ status: 'registered' })
    } finally {
      hashing--
    }
  })
  app.use('/api/v1', accounts(db, origin))
  app.use((_req, res) => {
    res.status(404).json({ error: 'not_found' })
  })
  const errors: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) return next(err)
    const status = [400, 413, 415].includes(err.status) ? err.status : 503
    res.status(status).json({ error: status === 503 ? 'temporarily_unavailable' : 'invalid_body' })
  }
  app.use(errors)
  return app
}
