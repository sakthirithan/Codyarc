import { live } from './live.js'
import { pino } from 'pino'
import { database } from './database.js'
import { parseConfig } from './config.js'
import { createApp } from './app.js'
import { mailer } from './mail.js'
import { expire } from './registration.js'

const config = parseConfig(process.env)
const db = database(config.DATABASE_URL)
const log = pino()
const app = createApp(db, config.WEB_ORIGIN, mailer(config), log)
const server = app.listen(config.API_PORT, '127.0.0.1', () =>
  log.info({ port: config.API_PORT }, 'CodyArc registration API listening'),
)
const stopLive = live(server, db, config.WEB_ORIGIN, config.DATABASE_URL)
const cleanup = () => expire(db).catch(() => log.warn('Registration cleanup unavailable'))
const timer = setInterval(cleanup, 5 * 60_000)
void cleanup()
function close() {
  stopLive()
  clearInterval(timer)
  server.close(() => {
    void db.$disconnect()
  })
}
process.once('SIGINT', close)
process.once('SIGTERM', close)
