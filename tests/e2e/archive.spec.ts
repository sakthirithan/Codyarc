import { readFile } from 'node:fs/promises'
import { test, expect } from '@playwright/test'
import { unzipSync } from 'fflate'

test('review exclusions, cancel and export saved bytes, including empty folders', async ({ page }) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => {
      const root = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle('workspace', { create: true })
      const dir = await root.getDirectoryHandle('src', { create: true })
      const vendor = await root.getDirectoryHandle('node_modules', { create: true })
      await dir.getDirectoryHandle('empty', { create: true })
      async function write(
        folder: FileSystemDirectoryHandle,
        name: string,
        bytes: string | Uint8Array<ArrayBuffer>,
      ) {
        const file = await folder.getFileHandle(name, { create: true })
        const writer = await file.createWritable()
        await writer.write(bytes)
        await writer.close()
      }
      await write(vendor, 'dep.js', 'dependency')
      await write(root, '.env.local', 'private')
      await write(root, 'notes.txt', 'leave out')
      await write(root, 'README.md', 'αβ\r\n')
      await write(dir, 'bytes.bin', new Uint8Array([0, 255, 10, 127]))
      await write(dir, '日本語.txt', '')
      return root
    }
  })
  await page.goto('/')
  const button = (name: string) => page.getByRole('button', { name, exact: true }).first()
  await button('Open Folder').click()
  await expect(page.getByRole('treeitem', { name: 'workspace', exact: true })).toBeVisible()
  const open = async () => {
    await button('File').click()
    await page.getByRole('menuitem', { name: 'Export Workspace ZIP' }).click()
    await button('Review Files').click()
    await expect(page.getByText('Skipped · .env.local')).toBeVisible()
    await expect(page.getByText('Excluded · node_modules')).toBeVisible()
  }
  await open()
  await button('Cancel').click()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await open()
  const exclude = page.getByLabel(/Exclude file and folder names/)
  await exclude.fill((await exclude.inputValue()) + ', NOTES.txt')
  await expect(button('Create ZIP')).not.toBeVisible()
  await button('Review Files').click()
  await expect(page.getByText('Excluded · notes.txt')).toBeVisible()
  await button('Create ZIP').click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Download ZIP' }).click(),
  ])
  const data = await readFile(await download.path())
  const contents = unzipSync(new Uint8Array(data))
  expect(Object.keys(contents).sort()).toEqual([
    'README.md',
    'src/',
    'src/bytes.bin',
    'src/empty/',
    'src/日本語.txt',
  ])
  expect([...contents['src/bytes.bin']]).toEqual([0, 255, 10, 127])
  expect(new TextDecoder().decode(contents['README.md'])).toBe('αβ\r\n')
  expect(contents['src/日本語.txt'].byteLength).toBe(0)
})
