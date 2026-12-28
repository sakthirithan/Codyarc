import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { expect, test, type Page } from '@playwright/test'

async function installed(p: Page) {
  await p.goto('/')
  await expect(p.getByRole('heading', { name: 'CodyArc' })).toBeVisible()
  await p.waitForFunction(
    async () => !!(await navigator.serviceWorker.getRegistration())?.active,
    undefined,
    { timeout: 18000 },
  )
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
}
test('offline reload loads Monaco, opens a new language and saves without caching project data', async ({
  page: p,
  context,
}) => {
  await p.addInitScript(() => {
    window.showDirectoryPicker = async () => {
      const dir = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle('private-project', { create: true })
      const file = await dir.getFileHandle('example.py', { create: true })
      const w = await file.createWritable()
      await w.write('print("hello")')
      await w.close()
      return dir
    }
  })
  await installed(p)
  await p.locator('nav [title=Settings]').click()
  await expect(p.locator('aside')).toContainText('cached for offline startup')
  await p.locator('nav [title=Explorer]').click()
  await context.setOffline(true)
  const response = await p.reload()
  expect(response?.fromServiceWorker()).toBe(true)
  await p.locator('.actions .primary').click()
  await p.getByRole('treeitem', { name: 'example.py' }).click()
  await expect(p.locator('.view-lines')).toContainText('hello')
  await expect(p.locator('footer')).toContainText('python')
  await p.locator('.view-lines').click()
  await p.keyboard.press('Control+End')
  await p.keyboard.insertText(' #offline')
  await p.keyboard.press('Control+s')
  // Reading a File snapshot during an atomic replacement can throw NotReadableError.
  await expect(p.locator('footer [data-status]')).toHaveAttribute('data-status', 'saved')
  await expect
    .poll(() =>
      p.evaluate(async () => {
        const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('private-project')
        return (await (await dir.getFileHandle('example.py')).getFile()).text()
      }),
    )
    .toContain('#offline')
  const snapshot = await p.evaluate(async () => {
    const key = (await caches.keys()).find((k) => k.startsWith('codyarc-static-v1-'))!
    const files = await (await caches.open(key)).keys()
    return files.map((f) => new URL(f.url).pathname)
  })
  expect(snapshot.filter((v) => v.includes('.worker-'))).toHaveLength(5)
  expect(snapshot).toContain('/manifest.webmanifest')
  expect(
    snapshot.every(
      (v) =>
        v.startsWith('/assets/') ||
        v.startsWith('/branding/app-') ||
        ['/index.html', '/favicon.svg', '/manifest.webmanifest'].includes(v),
    ),
  ).toBeTruthy()
  for (const path of ['/api/v1/users', '/?secret=private', '/index.html?key=test']) {
    expect(
      await p.evaluate(
        async (url) =>
          fetch(url).then(
            () => true,
            () => false,
          ),
        path,
      ),
    ).toBe(false)
  }
})
test('evicted cache gives a recoverable page and repairs on reconnect', async ({ page: p, context }) => {
  await installed(p)
  await p.reload()
  await p.evaluate(async () => {
    const cache = (await caches.keys()).find((k) => k.startsWith('codyarc-static-v1-'))!
    await caches.delete(cache)
  })
  await context.setOffline(true)
  const res = await p.reload()
  expect(res?.status()).toBe(503)
  await expect(p.getByText(/Reconnect and reload/)).toBeVisible()
  await context.setOffline(false)
  await p.reload()
  await expect(p.getByRole('heading', { name: 'CodyArc' })).toBeVisible()
  await context.setOffline(true)
  await p.reload()
  await expect(p.locator('.selector')).toBeVisible()
})

test('integrity failure preserves the active release and a valid upgrade waits for clients', async ({
  page,
  context,
}) => {
  const source = await readFile('build/shell-worker.js', 'utf8')
  let revision = 'initial'
  const server = createServer((req, res) => {
    const html = '<h1>' + revision + '</h1>'
    res.setHeader('Cache-Control', 'no-cache')
    if (req.url === '/sw.js') {
      res.setHeader('Content-Type', 'application/javascript')
      const integrity = 'sha256-' + createHash('sha256').update(html).digest('base64')
      res.end(
        'const shell=' +
          JSON.stringify({ revision, assets: [['/index.html', integrity]] }) +
          '\n' +
          source,
      )
    } else {
      res.setHeader('Content-Type', 'text/html')
      res.end(revision === 'broken' ? 'wrong bytes' : html)
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  try {
    await page.goto(origin)
    await page.evaluate(async () => {
      await caches.open('other-application')
      await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      await navigator.serviceWorker.ready
    })
    await page.reload()
    const update = () =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready
        const state = new Promise<string>((resolve) =>
          registration.addEventListener(
            'updatefound',
            () => {
              const next = registration.installing!
              next.addEventListener('statechange', () => {
                if (['installed', 'redundant'].includes(next.state)) resolve(next.state)
              })
            },
            { once: true },
          ),
        )
        await registration.update()
        return state
      })
    revision = 'broken'
    expect(await update()).toBe('redundant')
    expect(await page.evaluate(() => caches.keys())).toContain('codyarc-static-v1-initial')
    revision = 'updated'
    expect(await update()).toBe('installed')
    expect(await page.evaluate(async () => Boolean((await navigator.serviceWorker.ready).waiting))).toBe(
      true,
    )
    expect(await page.evaluate(async () => (await fetch('/index.html')).text())).toContain('initial')
    await page.close()
    const fresh = await context.newPage()
    await fresh.goto(origin)
    await expect(fresh.locator('h1')).toHaveText('updated')
    await expect
      .poll(() => fresh.evaluate(() => caches.keys()))
      .toEqual(['other-application', 'codyarc-static-v1-updated'])
  } finally {
    server.close()
    server.closeAllConnections()
  }
})
