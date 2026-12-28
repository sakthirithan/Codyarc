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
  await t.test('private projects isolate owners and serialize competing edits', async () => {
    const client = request.agent(app)
    const signed = await client
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .send({ email, password })
      .expect(200)
    const send = (id: string, body: object) =>
      client
        .post('/api/v1/workspaces' + (id ? '/' + id : ''))
        .set('Origin', origin)
        .set('X-CSRF-Token', signed.body.csrf)
        .send(body)
    await request(app).get('/api/v1/workspaces').expect(401)
    const created = await send('', { name: 'Notes' }).expect(201)
    const id = created.body.id
    await send('', { name: 'Notes' }).expect(409)
    const other = await db.user.create({
      data: {
        email: randomUUID() + '@example.test',
        displayName: 'Other',
        passwordHash: 'disabled',
        emailVerifiedAt: new Date(),
      },
    })
    try {
      const secret = await db.workspace.create({ data: { ownerId: other.id, name: 'Private' } })
      await send(secret.id, { op: 'list', path: '' }).expect(404)
      await send(secret.id, { op: 'snapshot' }).expect(404)
      await send(secret.id, { op: 'delete', name: 'Private' }).expect(404)
      const list = await client.get('/api/v1/workspaces').expect(200)
      assert.deepEqual(
        list.body.map((v: { id: string }) => v.id),
        [id],
      )
    } finally {
      await db.user.delete({ where: { id: other.id } })
    }
    await send(id, { op: 'create', path: '../x', dir: false }).expect(400)
    await send(id, { op: 'create', path: 'src/app.ts', dir: false }).expect(409)
    await send(id, { op: 'create', path: 'src', dir: true }).expect(200)
    await send(id, { op: 'create', path: 'src/app.ts', dir: false }).expect(200)
    const read = await send(id, { op: 'read', path: 'src/app.ts' }).expect(200)
    const write = {
      op: 'write',
      path: 'src/app.ts',
      id: read.body.entry.id,
      revision: 1,
      text: 'console.log(1)',
    }
    await send(id, { ...write, text: 'a'.repeat(1048577) }).expect(413)
    const races = await Promise.all([send(id, write), send(id, write)])
    assert.deepEqual(races.map((x) => x.status).sort(), [200, 409])
    await send(id, { op: 'transfer', path: 'src', to: 'src/deep', move: true }).expect(409)
    await send(id, { op: 'transfer', path: 'src', to: 'dup', move: false }).expect(200)
    await send(id, { op: 'transfer', path: 'src', to: 'lib', move: true }).expect(200)
    const original = (await send(id, { op: 'read', path: 'lib/app.ts' }).expect(200)).body.entry
    assert.equal(original.id, write.id)
    assert.equal(original.text, write.text)
    const copy = (await send(id, { op: 'read', path: 'dup/app.ts' })).body.entry
    assert.notEqual(copy.id, original.id)
    assert.equal(copy.text, original.text)
    const profile = '/api/v1/account/profile'
    await request(app).get(profile).expect(401)
    const details = (await client.get(profile).expect(200)).body
    assert.equal(details.projects, 1)
    assert.equal(details.bytes, 2 * Buffer.byteLength(write.text))
    assert.equal(details.verified, true)
    const previous = details.displayName
    const edit = (body: object) =>
      client
        .post(profile)
        .set('Origin', origin)
        .set('X-CSRF-Token', signed.body.csrf)
        .send({ previous, ...body })
    await client.post(profile).set('Origin', origin).send({ previous, displayName: 'Bad' }).expect(403)
    await edit({ displayName: '   ' }).expect(400)
    await edit({ displayName: 'New name', email: 'other@example.test' }).expect(400)
    await edit({ displayName: '  New name ' }).expect(200)
    await edit({ displayName: 'Overwritten' }).expect(409)
    assert.equal(
      (await client.get('/api/v1/auth/session').expect(200)).body.user.displayName,
      'New name',
    )
    await send(id, { op: 'remove', path: 'dup' }).expect(200)
    assert.equal((await send(id, { op: 'list', path: '' })).body.entries.length, 1)
    await send(id, { op: 'rename', name: 'Docs' }).expect(200)
    await send(id, { op: 'delete', name: 'Notes' }).expect(409)
    await send(id, { op: 'delete', name: 'Docs' }).expect(200)
    await send(id, { op: 'list', path: '' }).expect(404)
  })
  await t.test('invitation scope, role enforcement, revocation and single use', async () => {
    const user = await db.user.findUniqueOrThrow({ where: { email } })
    const guest = await db.user.create({
      data: {
        displayName: 'Guest',
        email: randomUUID() + '@example.test',
        passwordHash: user.passwordHash,
        emailVerifiedAt: new Date(),
      },
    })
    async function login(email: string) {
      const client = request.agent(app)
      const result = await client
        .post('/api/v1/auth/login')
        .set('Origin', origin)
        .send({ email, password })
        .expect(200)
      return (path: string, data: object) =>
        client
          .post('/api/v1/' + path)
          .set('Origin', origin)
          .set('X-CSRF-Token', result.body.csrf)
          .send(data)
    }
    try {
      const owner = await login(email),
        member = await login(guest.email)
      const id = (await owner('workspaces', { name: 'Team' }).expect(201)).body.id
      const share = 'sharing/' + id,
        fs = 'workspaces/' + id
      const code = (await owner(share, { op: 'invite', role: 'viewer', email: guest.email }).expect(200))
        .body.code
      await owner('sharing/respond', { code, accept: true }).expect(404)
      await member('sharing/respond', { code, accept: true }).expect(200)
      await member('sharing/respond', { code, accept: true }).expect(404)
      await member(fs, { op: 'list', path: '' }).expect(200)
      const create = { op: 'create', path: 'hello', dir: false }
      await member(fs, create).expect(404)
      await member(share, { op: 'invite', role: 'editor' }).expect(404)
      await owner(share, { op: 'role', id: guest.id, role: 'editor' }).expect(200)
      await member(fs, create).expect(200)
      await member(fs, { op: 'delete', name: 'Team' }).expect(404)
      await owner(share, { op: 'remove', id: guest.id }).expect(200)
      await member(fs, { op: 'read', path: 'hello' }).expect(404)
      const link = (await owner(share, { op: 'invite', role: 'editor' })).body.code
      const pending = (await owner(share, { op: 'list' })).body.pending[0]
      await owner(share, { op: 'revoke', id: pending.id }).expect(200)
      await member('sharing/respond', { code: link, accept: true }).expect(404)
    } finally {
      await db.user.delete({ where: { id: guest.id } })
    }
  })
  await t.test(
    'reset codes are purpose bound, single use and immediately revoke existing sessions',
    async () => {
      const auth = '/api/v1/auth/'
      const path = auth + 'password-reset'
      const session = request.agent(app)
      await session
        .post(auth + 'login')
        .set('Origin', origin)
        .send({ email, password })
        .expect(200)
      const replacement = 'a different password for testing recovery'
      const confirm = (code: string) =>
        request(app)
          .post(path + '/confirm')
          .set('Origin', origin)
          .send({ email, password: replacement, code })
      await request(app).post(path).set('Origin', 'https://other.test').send({ email }).expect(403)
      const unknown = await request(app)
        .post(path)
        .set('Origin', origin)
        .send({ email: randomUUID() + '@example.test' })
        .expect(202)
      const send = async () => {
        const count = messages.length
        const response = await request(app).post(path).set('Origin', origin).send({ email }).expect(202)
        assert.deepEqual(unknown.body, response.body)
        for (let i = 0; i < 100 && messages.length === count; i++)
          await new Promise((resolve) => setTimeout(resolve, 30))
        assert.equal(messages.length, count + 1)
        assert.match(messages.at(-1)!, /Reset your CodyArc password/)
        return code()
      }
      const expired = await send()
      const { createHash } = await import('node:crypto')
      const user = await db.user.findUniqueOrThrow({ where: { email } })
      const digest = createHash('sha256')
        .update(JSON.stringify(['reset', user.id, email, user.passwordHash, expired]))
        .digest('hex')
      await db.registration.update({ where: { digest }, data: { expiresAt: new Date(0) } })
      await confirm(expired).expect(400)
      const a = await send(),
        b = await send()
      await post({ email, code: a, displayName: 'Test', password: replacement }, '/confirm').expect(400)
      const results = await Promise.all([confirm(a), confirm(b)])
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 400])
      await confirm(a).expect(400)
      await confirm(b).expect(400)
      await session.get(auth + 'session').expect(401)
      await session
        .post(auth + 'login')
        .set('Origin', origin)
        .send({ email, password })
        .expect(401)
      await session
        .post(auth + 'login')
        .set('Origin', origin)
        .send({ email, password: replacement })
        .expect(200)
    },
  )
  await t.test('session management never exposes credentials or revokes another account', async () => {
    const auth = '/api/v1/auth/'
    const agent = request.agent(app)
    const signed = await agent
      .post(auth + 'login')
      .set('Origin', origin)
      .set('User-Agent', 'Firefox/123 Windows private-marker')
      .send({ email, password: 'a different password for testing recovery' })
      .expect(200)
    const list = await agent.get(auth + 'sessions').expect(200)
    const current = list.body.find((s: { current: boolean }) => s.current)
    assert.equal(current.device, 'Firefox on Windows')
    assert.deepEqual(Object.keys(current).sort(), ['current', 'device', 'expiresAt', 'id'])
    assert.ok(!list.text.includes(signed.body.csrf))
    const revoke = (id: string) =>
      agent
        .post(auth + 'sessions/revoke')
        .set('Origin', origin)
        .set('X-CSRF-Token', signed.body.csrf)
        .send({ id })
    await revoke(current.id).expect(400)
    const foreign = await db.user.create({
      data: {
        displayName: 'Other',
        email: randomUUID() + '@example.test',
        emailVerifiedAt: new Date(),
        passwordHash: 'disabled',
      },
    })
    try {
      const other = await db.session.create({
        data: {
          userId: foreign.id,
          digest: randomUUID().replaceAll('-', '').repeat(2),
          csrf: randomUUID(),
          expiresAt: new Date(Date.now() + 60000),
        },
      })
      await revoke(other.publicId).expect(404)
      assert.equal(await db.session.count({ where: { userId: foreign.id } }), 1)
      const previous = list.body.find((s: { current: boolean }) => !s.current)
      await agent
        .post(auth + 'sessions/revoke')
        .set('Origin', origin)
        .send({ id: previous.id })
        .expect(403)
      await revoke(previous.id).expect(204)
      await revoke(previous.id).expect(404)
      await agent.get(auth + 'session').expect(200)
    } finally {
      await db.user.delete({ where: { id: foreign.id } })
    }
  })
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
