import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { verify } from 'argon2'
import request from 'supertest'
import { admit, issue } from '../src/registration.js'
import { createApp } from '../src/app.js'
import { parseConfig } from '../src/config.js'
import { fixture } from './fixture.js'

test('registration against disposable PostgreSQL and a local SMTP receiver', async (t) => {
  const origin = 'http://localhost:5173'
  const { app, db, email, code, config, log, close, messages } = await fixture(origin)
  t.after(close)
  const path = '/api/v1/auth/registration'
  const post = (body: object, suffix = '') =>
    request(app)
      .post(path + suffix)
      .set('Origin', origin)
      .send(body)
  await t.test(
    'rejects production misconfiguration, untrusted origins, payloads and malformed input',
    async () => {
      const env = {
        ...config,
        NODE_ENV: 'production',
        API_PORT: '4100',
        SMTP_PORT: '587',
        SMTP_USER: 'test',
        SMTP_PASSWORD: 'test',
        WEB_ORIGIN: 'https://example.test',
        DATABASE_URL: 'postgresql://test:test@localhost/db?sslmode=verify-full',
      }
      assert.equal(parseConfig(env).NODE_ENV, 'production')
      for (const patch of [
        { WEB_ORIGIN: origin },
        { SMTP_PASSWORD: '' },
        { DATABASE_URL: 'postgresql://test:test@localhost/db' },
      ])
        assert.throws(() => parseConfig({ ...env, ...patch }))
      await request(app).get('/api/v1/health/ready').expect(200)
      await request(app).post(path).send({ email }).expect(403)
      await request(app)
        .post(path)
        .set('Origin', 'https://untrusted.invalid')
        .send({ email })
        .expect(403)
      await request(app).post(path).set('Origin', origin).send('text').expect(415)
      await post({ email, role: 'admin' }).expect(400)
      await post({ email: 'x'.repeat(5000) }).expect(413)
      assert.equal(messages.length, 0)
    },
  )
  const password = 'bright clouds over two quiet lakes'
  await t.test('sends a code but never exposes the secret in API output', async () => {
    const result = await post({ email: email.toUpperCase() })
      .expect(202)
      .expect('Cache-Control', 'no-store')
    assert.ok(result.headers['x-request-id'])
    assert.deepEqual(result.body, { status: 'requested' })
    assert.ok(code())
    assert.equal(await db.user.count({ where: { email } }), 0)
  })
  await t.test('rejects wrong address, weak password and expired codes', async () => {
    let expired = ''
    await issue(
      db,
      async (_to, v) => {
        expired = v
      },
      email,
    )
    const { createHash } = await import('node:crypto')
    const digest = createHash('sha256')
      .update(JSON.stringify(['registration', email, expired]))
      .digest('hex')
    await db.registration.update({ where: { digest }, data: { expiresAt: new Date(0) } })
    const data = { email, code: code(), displayName: 'Test developer', password }
    for (const body of [
      { ...data, email: 'other@example.test' },
      { ...data, password: 'weak' },
      { ...data, code: expired },
    ])
      await post(body, '/confirm').expect(400)
    await db.registration.delete({ where: { digest } })
  })
  await t.test(
    'one verified account wins concurrent redemption and credentials cannot be replaced',
    async () => {
      const data = { email, displayName: 'Test developer', code: code(), password }
      const results = await Promise.all([post(data, '/confirm'), post(data, '/confirm')])
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 400])
      await post(data, '/confirm').expect(400)
      await post({ email }).expect(202)
      await post({ ...data, code: code(), password: 'a different long password' }, '/confirm').expect(
        400,
      )
      const user = await db.user.findUniqueOrThrow({ where: { email } })
      assert.match(user.passwordHash, /^\$argon2id\$/)
      assert.ok(await verify(user.passwordHash, password))
      assert.equal(user.displayName, data.displayName)
      await post({ email }).expect(202)
      assert.equal(messages.length, 2)
    },
  )
  await t.test(
    'sessions require valid credentials, origin and CSRF, expire and support revocation',
    async () => {
      const auth = '/api/v1/auth/'
      const first = request.agent(app),
        second = request.agent(app)
      await first
        .post(auth + 'login')
        .set('Origin', 'https://other.test')
        .send({ email, password })
        .expect(403)
      await first
        .post(auth + 'login')
        .set('Origin', origin)
        .send({ email, password: 'wrong' })
        .expect(401)
      const result = await first
        .post(auth + 'login')
        .set('Origin', origin)
        .send({ email, password })
        .expect(200)
      assert.match(result.headers['set-cookie'][0], /HttpOnly/)
      assert.match(result.headers['set-cookie'][0], /SameSite=Strict/)
      assert.equal(result.body.user.passwordHash, undefined)
      const signed = await second
        .post(auth + 'login')
        .set('Origin', origin)
        .send({ email, password })
        .expect(200)
      await first.get(auth + 'session').expect(200)
      await first
        .post(auth + 'logout')
        .set('Origin', origin)
        .send({})
        .expect(403)
      await first
        .post(auth + 'logout')
        .set('Origin', origin)
        .set('X-CSRF-Token', result.body.csrf)
        .send({})
        .expect(204)
      await first.get(auth + 'session').expect(401)
      await second.get(auth + 'session').expect(200)
      await first
        .post(auth + 'login')
        .set('Origin', origin)
        .send({ email, password })
        .expect(200)
      await second
        .post(auth + 'logout')
        .set('Origin', origin)
        .set('X-CSRF-Token', signed.body.csrf)
        .send({ all: true })
        .expect(204)
      await first.get(auth + 'session').expect(401)
      await second.get(auth + 'session').expect(401)
      const again = await first
        .post(auth + 'login')
        .set('Origin', origin)
        .send({ email, password })
        .expect(200)
      await db.session.updateMany({
        where: { userId: again.body.user.id },
        data: { expiresAt: new Date(0) },
      })
      await first.get(auth + 'session').expect(401)
    },
  )
  await t.test('atomic rate limit is shared under contention', async () => {
    const key = randomUUID()
    const results = await Promise.all(Array.from({ length: 12 }, () => admit(db, 'test', key, 3)))
    assert.equal(results.filter(Boolean).length, 3)
  })
  await t.test('mail errors return safe status without leaking transport details', async () => {
    const unavailable = createApp(
      db,
      origin,
      async () => {
        throw Error('mail credential')
      },
      log,
    )
    const response = await request(unavailable)
      .post(path)
      .set('Origin', origin)
      .send({ email: randomUUID() + '@example.test' })
      .expect(503)
    assert.deepEqual(response.body, { error: 'temporarily_unavailable' })
  })
})
