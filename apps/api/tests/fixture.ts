import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { SMTPServer } from 'smtp-server'
import { pino } from 'pino'
import { database } from '../src/database.js'
import { parseConfig } from '../src/config.js'
import { mailer } from '../src/mail.js'
import { createApp } from '../src/app.js'

export async function fixture(origin: string) {
  const url = new URL(process.env.TEST_DATABASE_URL ?? '')
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname !== '/codyarc_test')
    throw Error('Supply a disposable loopback codyarc_test database.')
  const db = database(url.href)
  const email = randomUUID() + '@example.test'
  const messages: string[] = []
  const smtp = new SMTPServer({
    disabledCommands: ['AUTH', 'STARTTLS'],
    disableReverseLookup: true,
    onData(stream, _session, done) {
      let content = ''
      stream.on('data', (chunk) => (content += chunk.toString()))
      stream.on('end', () => {
        messages.push(content)
        done()
      })
    },
  })
  smtp.listen(0, '127.0.0.1')
  await once(smtp.server, 'listening')
  const config = parseConfig({
    NODE_ENV: 'test',
    DATABASE_URL: url.href,
    WEB_ORIGIN: origin,
    EMAIL_FROM: 'no-reply@example.test',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: String((smtp.server.address() as AddressInfo).port),
  })
  const send = mailer(config)
  const log = pino({ enabled: false })
  const app = createApp(db, origin, send, log)
  return {
    email,
    db,
    app,
    log,
    config,
    messages,
    code: () => {
      const value = messages.at(-1)?.match(/^([a-zA-Z0-9_-]{43})\r?$/m)?.[1]
      if (!value) throw Error('Missing verification code')
      return value
    },
    async close() {
      smtp.close()
      await db.user.deleteMany({ where: { email } })
      await db.$disconnect()
    },
  }
}
