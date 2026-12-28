import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { hash } from 'argon2'
import { chromium, expect, type Page } from '@playwright/test'
import { WebSocket } from 'ws'
import { fixture } from './fixture.js'
import { live } from '../src/live.js'

async function instance(port = 0) {
  const site = express(),
    server = createServer(site)
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const address = (server.address() as AddressInfo).port
  const origin = 'http://127.0.0.1:' + address
  const env = await fixture(origin)
  site.use(express.static('../../dist'))
  site.use(env.app)
  const stop = live(server, env.db, origin, env.config.DATABASE_URL)
  return {
    origin,
    db: env.db,
    address,
    async shutdown() {
      stop()
      server.close()
      server.closeAllConnections()
      await env.close()
    },
  }
}
test(
  'three editors converge across two instances, survive restart and enforce revocation',
  { timeout: 95000 },
  async (t) => {
    const a = await instance()
    let b = await instance()
    const password = randomUUID()
    const passwordHash = await hash(password)
    const users = await Promise.all(
      ['Ada', 'Bea', 'Cam', 'Dee'].map((displayName) =>
        a.db.user.create({
          data: {
            email: randomUUID() + '@example.test',
            emailVerifiedAt: new Date(),
            displayName,
            passwordHash,
          },
        }),
      ),
    )
    const browser = await chromium.launch({ channel: process.env.CI ? 'chromium' : 'chrome' })
    t.after(async () => {
      await browser.close()
      await a.db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } })
      await a.shutdown()
      await b.shutdown()
    })
    const workspace = await a.db.workspace.create({
      data: {
        name: 'Team',
        ownerId: users[0].id,
        live: false,
        entries: { create: { path: 'hello.txt', text: 'base', bytes: 4, dir: false } },
      },
      include: { entries: true },
    })
    const file = workspace.entries[0].id
    async function join(i: number) {
      const page = await browser.newPage()
      page.setDefaultTimeout(10000)
      page.on('pageerror', (e) => console.log('page error', e.message.slice(0, 120)))
      const origin = i === 2 ? b.origin : a.origin
      const login = await page.request.post(origin + '/api/v1/auth/login', {
        headers: { origin },
        data: { email: users[i].email, password },
      })
      assert.equal(login.status(), 200)
      await page.goto(origin)
      await page.getByTitle('Account', { exact: true }).click()
      if (i > 0) await page.getByRole('button', { name: 'Accept', exact: true }).click()
      await page.getByRole('button', { name: 'Open Team' }).click()
      await page.getByRole('treeitem', { name: 'hello.txt' }).click()
      if (i === 0) {
        await page.locator('.view-lines').first().waitFor()
        await page.getByTitle('Account', { exact: true }).click()
        await page.getByRole('button', { name: 'Share Team' }).click()
        for (const [index, user] of users.slice(1).entries()) {
          await page.getByRole('textbox', { name: 'Invite email' }).fill(user.email)
          await page.getByLabel('Invitation role').selectOption(index === 2 ? 'viewer' : 'editor')
          await page.getByRole('button', { name: 'Invite', exact: true }).click()
          await expect(page.getByRole('button', { name: 'Revoke' })).toHaveCount(index + 1)
        }
        await page.getByRole('button', { name: 'Close account' }).click()
      }
      await expect(page.locator('.sharedBar')).toContainText('Live', { timeout: 10000 })
      return { page, csrf: (await login.json()).csrf }
    }
    const sessions = [await join(0), ...(await Promise.all([1, 2, 3].map(join)))]
    const [p, q, r, v] = sessions.map((s) => s.page)
    const status = (page: Page) => page.locator('.sharedBar')
    const lines = (page: Page) => page.locator('.view-lines').first()
    async function append(page: Page, value: string) {
      await lines(page).click()
      await page.keyboard.press('Control+End')
      await page.keyboard.insertText(value)
    }
    await expect(status(p)).toContainText('Bea')
    await expect(status(p)).toContainText('Cam', { timeout: 10000 })
    await p.getByRole('button', { name: 'Follow Cam' }).click()
    await p.getByRole('button', { name: 'Stop following Cam' }).click()
    await expect(status(v)).toContainText('View only')
    await append(v, 'no')
    await expect(lines(v)).toHaveText('base')
    await Promise.all([append(p, 'A'), append(q, 'B'), append(r, 'C')])
    const pattern = /^base(?=.*A)(?=.*B)(?=.*C).{3}$/
    await expect(lines(v)).toHaveText(pattern, { timeout: 11000 })
    for (const page of [p, q, r]) await expect(lines(page)).toHaveText(await lines(v).innerText())
    await p.keyboard.press('Control+z')
    await expect(lines(v)).not.toContainText('A')
    await p.keyboard.press('Control+Shift+z')
    await expect(lines(v)).toHaveText(pattern)
    const port = b.address
    await b.shutdown()
    await expect(status(r)).toContainText('Offline')
    await append(r, 'D')
    await expect(status(r)).toContainText('Sync pending')
    await append(p, 'E')
    await expect(lines(q)).toContainText('E')
    b = await instance(port)
    await expect(status(r)).toContainText('Live', { timeout: 16000 })
    await expect(lines(p)).toContainText('D', { timeout: 12000 })
    await expect(lines(r)).toContainText('E', { timeout: 12000 })
    const saved = (await a.db.entry.findUniqueOrThrow({ where: { id: file } })).text
    for (const page of [p, q, r, v]) await expect(lines(page)).toHaveText(saved)
    const observer = await browser.newPage()
    const login = await observer.request.post(a.origin + '/api/v1/auth/login', {
      headers: { origin: a.origin },
      data: { email: users[3].email, password },
    })
    assert.equal(login.status(), 200)
    await observer.goto(a.origin)
    await observer.getByTitle('Account', { exact: true }).click()
    await observer.getByRole('button', { name: 'Open Team' }).click()
    await observer.getByRole('treeitem', { name: 'hello.txt' }).waitFor()
    const mutate = (data: object) =>
      p.request.post(a.origin + '/api/v1/workspaces/' + workspace.id, {
        headers: { origin: a.origin, 'X-CSRF-Token': sessions[0].csrf },
        data,
      })
    assert.equal((await mutate({ op: 'create', path: 'src', dir: true })).status(), 200)
    const list = async () =>
      (await (await mutate({ op: 'list', path: '' })).json()).entries as {
        path: string
        id: string
        tree: number
      }[]
    const src = (await list()).find((item) => item.path === 'src')!
    await expect(observer.getByRole('treeitem', { name: 'src' })).toBeVisible({ timeout: 8000 })
    assert.equal(
      (await mutate({ op: 'transfer', ...src, dir: undefined, to: 'lib', move: true })).status(),
      200,
    )
    await expect(observer.getByRole('treeitem', { name: 'lib' })).toBeVisible({ timeout: 8000 })
    assert.equal((await mutate({ op: 'remove', path: 'lib', tree: src.tree, id: src.id })).status(), 409)
    const lib = (await list()).find((item) => item.path === 'lib')!
    assert.equal(
      (await mutate({ op: 'remove', path: lib.path, tree: lib.tree, id: lib.id })).status(),
      200,
    )
    await expect(observer.getByRole('treeitem', { name: 'lib' })).toHaveCount(0, { timeout: 8000 })
    await observer.close()
    const cookies = await v.context().cookies()
    const socket = new WebSocket(a.origin.replace('http', 'ws') + '/api/v1/live', {
      origin: a.origin,
      headers: { cookie: cookies.map((c) => c.name + '=' + c.value).join('; ') },
    })
    await once(socket, 'open')
    socket.send(
      JSON.stringify({
        type: 'join',
        workspace: workspace.id,
        file,
        user: users[3].id,
        csrf: sessions[3].csrf,
        vector: 'AA==',
      }),
    )
    await once(socket, 'message')
    socket.send(JSON.stringify({ type: 'update', seq: 1, update: 'AAA=' }))
    assert.equal((await once(socket, 'close'))[0], 4403)
    const rest = await p.request.post(a.origin + '/api/v1/workspaces/' + workspace.id, {
      headers: { origin: a.origin, 'X-CSRF-Token': sessions[0].csrf },
      data: { op: 'write', path: 'hello.txt', id: file, revision: 1, text: 'replace' },
    })
    assert.equal(rest.status(), 409)
    await a.db.member.delete({
      where: { workspaceId_userId: { workspaceId: workspace.id, userId: users[1].id } },
    })
    await expect(status(q)).toContainText('Access ended')
    await append(q, 'forbidden')
    assert.equal((await a.db.entry.findUniqueOrThrow({ where: { id: file } })).text, saved)
  },
)
