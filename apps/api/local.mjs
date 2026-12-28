import { live } from './dist/src/live.js'
// Development-only loopback host. Never serve the test inbox on a public interface.
import express from 'express'
import { SMTPServer } from 'smtp-server'
import { pino } from 'pino'
import process from 'node:process'
import { setInterval } from 'node:timers'
import { fileURLToPath, URL } from 'node:url'
import { createApp } from './dist/src/app.js'
import { database } from './dist/src/database.js'
import { parseConfig } from './dist/src/config.js'
import { mailer } from './dist/src/mail.js'
import { expire } from './dist/src/registration.js'

const config = parseConfig(process.env)
const host = '127.0.0.1'
if (
  config.NODE_ENV !== 'development' ||
  config.WEB_ORIGIN !== 'http://127.0.0.1:4100' ||
  new URL(config.DATABASE_URL).hostname !== host ||
  new URL(config.DATABASE_URL).pathname !== '/codyarc_local' ||
  config.SMTP_HOST !== host ||
  config.SMTP_PORT !== 11025
)
  throw Error('Expected the isolated local development configuration.')
const db = database(config.DATABASE_URL)
const log = pino()
const inbox = []
const smtp = new SMTPServer({
  disabledCommands: ['AUTH', 'STARTTLS'],
  size: 12000,
  disableReverseLookup: true,
  onData(stream, _session, done) {
    let message = ''
    stream.on('data', (buf) => {
      if (message.length < 12000) message += buf.toString()
    })
    stream.on('end', () => {
      const code = message.match(/^([\w-]{43})\r?$/m)?.[1]
      if (code) {
        inbox.unshift({ code, time: Date.now() })
        inbox.splice(10)
      }
      done()
    })
  },
})
function local(port) {
  const app = express()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    if (req.get('Host') !== host + ':' + port) return res.sendStatus(403)
    res.set({
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-cache',
    })
    next()
  })
  return app
}
const box = local(18025)
box.get('/', (req, res) => {
  if (!['none', 'same-site', 'same-origin', undefined].includes(req.get('Sec-Fetch-Site')))
    return res.sendStatus(403)
  const messages = inbox.filter((m) => Date.now() - m.time < 900000)
  res
    .set('Cache-Control', 'no-store')
    .type('text/plain')
    .send(
      [
        'CodyArc local test inbox',
        'Development codes only. No external mail is sent.',
        'Most recent first. Refresh for new messages.',
        '',
        ...messages.map((m) => new Date(m.time).toLocaleTimeString() + '\n' + m.code + '\n'),
        messages.length ? '' : 'Waiting for the first code…',
      ].join('\n'),
    )
})
const app = local(4100)
app.use(express.static(fileURLToPath(new URL('../../dist/', import.meta.url)), { dotfiles: 'deny' }))
app.use(createApp(db, config.WEB_ORIGIN, mailer(config), log))
await db.$connect()
smtp.listen(11025, host)
box.listen(18025, host)
const site = app.listen(4100, host, () => log.info('CodyArc running at http://127.0.0.1:4100'))
live(site, db, config.WEB_ORIGIN, config.DATABASE_URL)
setInterval(() => expire(db).catch(() => log.warn('Cleanup failed')), 300000).unref()
