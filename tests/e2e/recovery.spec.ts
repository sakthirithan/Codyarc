import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first()
const label = 'Download Recovery Copy'
async function copy(page: Page, action: Locator) {
  const [file] = await Promise.all([page.waitForEvent('download'), action.click()])
  expect(file.suggestedFilename()).toBe('CodyArc-draft.md.recovery.txt')
  expect(await readFile(await file.path(), 'utf8')).toBe('\uFEFFone\r\ntwo 🌱')
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.showDirectoryPicker = async () => {
      const dir = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle('project', { create: true })
      const file = await dir.getFileHandle('draft.md', { create: true })
      const writer = await file.createWritable()
      await writer.write('\uFEFFone\r\ntwo')
      await writer.close()
      return dir
    }
  })
  await page.goto('/')
  await button(page, 'Open Folder').click()
  await page.getByRole('treeitem', { name: 'draft.md' }).click()
  await button(page, 'Auto Save').click()
  await page.locator('.view-lines').first().click()
  await page.keyboard.press('Control+End')
  await page.keyboard.insertText(' 🌱')
  await expect(page.locator('footer')).toContainText('Local draft')
})

test('export a draft before and after refresh, then cancel and confirm discard', async ({ page }) => {
  await button(page, 'File').click()
  await copy(page, page.getByRole('menuitem', { name: label }))
  await expect(page.locator('footer')).toContainText('Local draft')
  await page.reload()
  await page.locator('.recent button').first().click()
  const modal = page.getByRole('dialog')
  await expect(modal).toContainText('Recover local draft?')
  await copy(page, button(page, label))
  await button(page, 'Discard').click()
  await expect(modal).toContainText('Discard local draft?')
  await button(page, 'Cancel').click()
  await expect(modal).toContainText('Recover local draft?')
  await button(page, 'Discard').click()
  await button(page, 'Discard').click()
  await expect(page.locator('.view-lines').first()).toContainText('two')
  await expect(page.locator('.view-lines').first()).not.toContainText('🌱')
  await page.reload()
  await page.locator('.recent button').first().click()
  await expect(page.locator('.view-lines').first()).toContainText('two')
  await expect(modal).not.toBeVisible()
  expect(
    await page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('project')
      return (await (await dir.getFileHandle('draft.md')).getFile()).text()
    }),
  ).toBe('one\r\ntwo')
})

test('export during conflicts without overwriting or recreating a missing file', async ({ page }) => {
  await page.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('project')
    const writer = await (await dir.getFileHandle('draft.md')).createWritable()
    await writer.write('external')
    await writer.close()
  })
  await page.keyboard.press('Control+s')
  const modal = page.getByRole('dialog')
  await expect(modal).toContainText('File changed on disk')
  await copy(page, button(page, label))
  await button(page, 'Cancel').click()
  expect(
    await page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('project')
      const value = await (await (await dir.getFileHandle('draft.md')).getFile()).text()
      await dir.removeEntry('draft.md')
      return value
    }),
  ).toBe('external')
  await page.keyboard.press('Control+s')
  await expect(modal).toContainText('File missing')
  await copy(page, button(page, label))
  await button(page, 'Cancel').click()
  expect(
    await page.evaluate(async () => {
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('project')
      return dir.getFileHandle('draft.md').then(
        () => 'exists',
        (e: DOMException) => e.name,
      )
    }),
  ).toBe('NotFoundError')
})
