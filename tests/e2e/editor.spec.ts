import { test, expect, type Page } from '@playwright/test'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true }).first()
const click = (p: Page, name: string) => button(p, name).click()
const item = (p: Page, name: string) => p.getByRole('treeitem', { name, exact: true })
async function create(p: Page, name: string, folder = false) {
  const mode = folder ? 'New Folder' : 'New File'
  await p.getByTitle(mode, { exact: true }).click()
  const input = p.getByRole('textbox', { name: mode })
  await input.fill(name)
  await input.press('Enter')
  await expect(item(p, name)).toBeVisible()
}
async function text(p: Page) {
  return p.evaluate(async () =>
    (
      await (
        await (
          await (await navigator.storage.getDirectory()).getDirectoryHandle('project')
        ).getFileHandle('main.js')
      ).getFile()
    ).text(),
  )
}
test.beforeEach(async ({ page: p }) => {
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 300))
  })
  p.on('pageerror', (e) => console.log('Page error', e.message))
  await p.addInitScript(() => {
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle('project', { create: true })
  })
  await p.goto('/')
  await expect(p.getByRole('heading', { name: 'CodyArc' })).toBeVisible()
  await p.screenshot({ path: 'test-results/welcome.png' })
  await click(p, 'Open Folder')
  await expect(item(p, 'project')).toBeVisible()
})
test('edit, save, search, external conflict, recovery and recent', async ({ page: p }) => {
  await create(p, 'main.js')
  await p.locator('.monaco-editor .view-lines').first().click()
  await p.keyboard.insertText('hello')
  await expect.poll(() => text(p)).toBe('hello')
  await click(p, 'Auto Save')
  await p.locator('.view-lines').first().click()
  await p.keyboard.press('Control+End')
  await p.keyboard.insertText(' world')
  await p.keyboard.press('Control+s')
  await expect.poll(() => text(p)).toBe('hello world')
  await p.keyboard.press('Control+Shift+f')
  await p.getByPlaceholder('Search workspace').fill('world')
  await expect(p.locator('aside .preview').filter({ hasText: 'hello world' })).toBeVisible()
  await p.keyboard.press('F1')
  await p.getByPlaceholder('Search commands').fill('Change Color Theme')
  await p.keyboard.press('Enter')
  await expect(p.locator('.shell')).toHaveClass(/light/)
  await p.locator('.view-lines').first().click()
  await p.keyboard.press('Control+End')
  await p.keyboard.insertText(' draft')
  await expect(p.locator('footer')).toContainText('Local draft')
  await p.evaluate(async () => {
    const f = await (
      await (await navigator.storage.getDirectory()).getDirectoryHandle('project')
    ).getFileHandle('main.js')
    const w = await f.createWritable()
    await w.write('external')
    await w.close()
  })
  await p.keyboard.press('Control+s')
  await expect(p.getByRole('dialog')).toContainText('File changed on disk')
  await click(p, 'Cancel')
  expect(await text(p)).toBe('external')
  await p.reload()
  await p.locator('.recent button').first().click()
  await click(p, 'Recover')
  await expect(p.locator('footer')).toContainText('unsaved')
  await click(p, 'File')
  await p.getByRole('menuitem', { name: 'Close Folder' }).click()
  await click(p, "Don't Save")
  await expect(p.getByText('No workspace open')).toBeVisible()
  expect(await text(p)).toBe('external')
})
test('folders, multiple tabs, rename, copy, move, delete and cancellation', async ({ page: p }) => {
  await create(p, 'src', true)
  await create(p, 'a.txt')
  await create(p, 'b.txt')
  await expect(p.locator('.tab')).toHaveCount(2)
  await item(p, 'b.txt').focus()
  await p.keyboard.press('F2')
  await p.getByLabel('Rename').fill('c.txt')
  await p.getByLabel('Rename').press('Enter')
  await expect(item(p, 'c.txt')).toBeVisible()
  for (const [key, name] of [
    ['c', 'a.txt'],
    ['x', 'c.txt'],
  ]) {
    await item(p, name).focus()
    await p.keyboard.press('Control+' + key)
    await item(p, 'project').focus()
    await p.keyboard.press('Control+v')
    await expect(item(p, name)).toHaveCount(key === 'c' ? 2 : 1)
    await expect(p.getByTitle(name, { exact: true }).first()).toBeVisible()
  }
  await item(p, 'src').focus()
  await p.keyboard.press('Delete')
  await click(p, 'Cancel')
  await item(p, 'src').focus()
  await p.keyboard.press('Delete')
  await click(p, 'Delete')
  await click(p, 'Delete All')
  await expect(item(p, 'src')).toHaveCount(0)
  await expect(item(p, 'a.txt')).toHaveCount(1)
})

async function type(p: Page, value: string) {
  await p.locator('.view-lines').first().click()
  await p.keyboard.press('Control+End')
  await p.keyboard.insertText(value)
}
test('write denied, retry, overlapping saves, offline edits and missing file', async ({ page: p }) => {
  await create(p, 'main.js')
  await p.evaluate(() => {
    const proto = FileSystemFileHandle.prototype,
      create = proto.createWritable
    let first = true
    proto.createWritable = async function (options) {
      if (first) {
        first = false
        throw new DOMException('Denied', 'NotAllowedError')
      }
      return create.call(this, options)
    }
  })
  await type(p, 'one')
  await p.keyboard.press('Control+s')
  await expect(p.locator('.toasts')).toContainText('Permission denied')
  expect(await text(p)).toBe('')
  await click(p, 'Retry Save')
  await expect.poll(() => text(p)).toBe('one')
  await p.evaluate(() => {
    const proto = FileSystemWritableFileStream.prototype,
      close = proto.close
    proto.close = async function () {
      await new Promise((resolve) => setTimeout(resolve, 350))
      await close.call(this)
    }
  })
  await p.context().setOffline(true)
  await type(p, ' two')
  await p.keyboard.press('Control+s')
  await expect(p.locator('footer')).toContainText('saving')
  await p.keyboard.insertText(' three')
  await expect.poll(() => text(p)).toBe('one two three')
  await p.evaluate(async () => {
    await (
      await (await navigator.storage.getDirectory()).getDirectoryHandle('project')
    ).removeEntry('main.js')
  })
  await type(p, ' four')
  await p.keyboard.press('Control+s')
  await click(p, 'Recreate')
  await expect.poll(() => text(p).catch(() => null)).toBe('one two three four')
})
test('fallback transfer, collision, descendant safety and failed copy', async ({ page: p }) => {
  await p.evaluate(() => {
    for (const proto of [
      FileSystemDirectoryHandle.prototype,
      FileSystemFileHandle.prototype,
      FileSystemHandle.prototype,
    ])
      Object.defineProperty(proto, 'move', { value: undefined })
  })
  await create(p, 'src', true)
  await create(p, 'inner', true)
  await item(p, 'src').focus()
  await p.keyboard.press('Control+x')
  await item(p, 'inner').focus()
  await p.keyboard.press('Control+v')
  await expect(p.locator('.toasts')).toContainText('itself')
  await item(p, 'inner').focus()
  await create(p, 'a.txt')
  await type(p, 'original')
  await p.keyboard.press('Control+s')
  await expect(p.locator('footer')).toContainText('saved')
  await item(p, 'src').focus()
  await p.keyboard.press('F2')
  await p.getByLabel('Rename').fill('lib')
  await p.keyboard.press('Enter')
  await expect(item(p, 'lib')).toBeVisible()
  await expect(button(p, 'a.txt')).toHaveAttribute('title', 'lib/inner/a.txt')
  await item(p, 'lib').focus()
  await p.keyboard.press('Control+c')
  await item(p, 'project').focus()
  await p.keyboard.press('Control+v')
  await expect(p.locator('.toasts')).toContainText('already exists')
  await p.evaluate(() => {
    FileSystemFileHandle.prototype.createWritable = async () => {
      throw new DOMException('test', 'NotAllowedError')
    }
  })
  await item(p, 'lib').focus()
  await p.keyboard.press('F2')
  await p.getByLabel('Rename').fill('next')
  await p.keyboard.press('Enter')
  await expect(p.locator('.toasts')).toContainText('Transfer incomplete')
  expect(
    await p.evaluate(async () => {
      let d = await navigator.storage.getDirectory()
      for (const n of ['project', 'lib', 'inner']) d = await d.getDirectoryHandle(n)
      return (await (await d.getFileHandle('a.txt')).getFile()).text()
    }),
  ).toBe('original')
})
test('save all, independent autosaves, quick open and closing unsaved', async ({ page: p }) => {
  await create(p, 'main.js')
  await type(p, 'first')
  await create(p, 'other.txt')
  await type(p, 'second')
  await expect.poll(() => text(p)).toBe('first')
  const other = () =>
    p.evaluate(async () =>
      (
        await (
          await (
            await (await navigator.storage.getDirectory()).getDirectoryHandle('project')
          ).getFileHandle('other.txt')
        ).getFile()
      ).text(),
    )
  await expect.poll(other).toBe('second')
  await click(p, 'Auto Save')
  await type(p, '!')
  await p.keyboard.press('Control+p')
  await p.getByPlaceholder('Search files by path').fill('main')
  await p.locator('.results button').first().click()
  await type(p, '!')
  await p.keyboard.press('Control+k')
  await p.keyboard.press('s')
  await expect.poll(other).toBe('second!')
  await expect.poll(() => text(p)).toBe('first!')
  await type(p, '?')
  await click(p, 'Close main.js')
  await click(p, 'Cancel')
  await expect(button(p, 'Close main.js')).toBeVisible()
  await click(p, 'Close main.js')
  await click(p, "Don't Save")
  expect(await text(p)).toBe('first!')
})

test('pending autosave follows rename and cannot resurrect deleted files', async ({ page: p }) => {
  await create(p, 'main.js')
  await type(p, 'keep')
  await item(p, 'main.js').focus()
  await p.keyboard.press('F2')
  await p.getByLabel('Rename').fill('changed.js')
  await p.keyboard.press('Enter')
  await expect(item(p, 'changed.js')).toBeVisible()
  const names = () =>
    p.evaluate(async () => {
      const result = []
      for await (const n of (
        await (await navigator.storage.getDirectory()).getDirectoryHandle('project')
      ).keys())
        result.push(n)
      return result
    })
  await expect
    .poll(() =>
      p.evaluate(async () =>
        (
          await (
            await (
              await (await navigator.storage.getDirectory()).getDirectoryHandle('project')
            ).getFileHandle('changed.js')
          ).getFile()
        ).text(),
      ),
    )
    .toBe('keep')
  expect(await names()).toEqual(['changed.js'])
  await type(p, 'discard')
  await item(p, 'changed.js').focus()
  await p.keyboard.press('Delete')
  await click(p, 'Delete')
  await click(p, "Don't Save")
  await expect(item(p, 'changed.js')).toHaveCount(0)
  await p.waitForTimeout(1200)
  expect(await names()).toEqual([])
})
test('workspace switch guard and persisted settings', async ({ page: p }) => {
  await create(p, 'main.js')
  await click(p, 'Auto Save')
  await type(p, 'text')
  await p.evaluate(() => {
    window.showDirectoryPicker = async () =>
      (await navigator.storage.getDirectory()).getDirectoryHandle('new-root', { create: true })
  })
  await click(p, 'File')
  await p.getByRole('menuitem', { name: 'Open Folder' }).click()
  await click(p, 'Cancel')
  await expect(item(p, 'project')).toBeVisible()
  await click(p, 'File')
  await p.getByRole('menuitem', { name: 'Open Folder' }).click()
  await click(p, 'Save')
  await expect(item(p, 'new-root')).toBeVisible()
  expect(await text(p)).toBe('text')
  await p.reload()
  await expect(button(p, 'Auto Save Off')).toBeVisible()
  await click(p, 'File')
  await p.getByRole('menuitem', { name: 'Open Recent' }).click()
  await p.getByRole('dialog').getByText('project', { exact: true }).click()
  await expect(item(p, 'main.js')).toBeVisible()
  await expect(p.locator('.view-lines').first()).toContainText('text')
  await p.screenshot({ path: 'test-results/editor.png' })
})
