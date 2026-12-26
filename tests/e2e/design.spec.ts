import { test, expect, type Page } from '@playwright/test'
const sample = `type Forecast = { temperature: number; clouds: number };

// Group hourly readings into a daily summary.
export function summarize(readings: Forecast[]) {
  const temperatures = readings.map(item => item.temperature);
  const high = Math.max(...temperatures);
  const low = Math.min(...temperatures);

  return {
    high,
    low,
    average: (high + low) / 2,
    sunny: readings.every(item => item.clouds < 20),
  };
}

export const cities = [
  { name: "Oslo", timezone: "Europe/Oslo" },
  { name: "Kyoto", timezone: "Asia/Tokyo" },
  { name: "Perth", timezone: "Australia/Perth" },
];

export function formatDegrees(value: number) {
  return Math.round(value) + "°C";
}
`
const fixtures: Record<string, string> = {
  'src/forecast.ts': sample,
  'src/types.ts': 'export interface Forecast { temperature: number; clouds: number }',
  'src/App.tsx': 'export const App = () => <main>Forecast</main>',
  'src/styles.css': '.forecast { color: blue; }',
  'src/main.js': 'const forecast = true;',
  'index.html': '<main>Forecast</main>',
  'README.md': '# Weather station',
  'package.json': '{"name":"weather-station"}',
  '.gitignore': 'dist',
  'tools/report.py': 'def report(): return 1',
  'tools/log.c': 'int main() { return 0; }',
  'tools/log.cpp': 'class Log {};',
  'tools/Weather.java': 'public class Weather {}',
}
async function start(page: Page) {
  await page.addInitScript((files) => {
    window.showDirectoryPicker = async () => {
      const root = await (
        await navigator.storage.getDirectory()
      ).getDirectoryHandle('Weather Station', { create: true })
      for (const name of ['public', 'docs', 'tests', 'src/components']) {
        let dir = root
        for (const part of name.split('/')) dir = await dir.getDirectoryHandle(part, { create: true })
      }
      for (const [path, text] of Object.entries(files)) {
        let dir = root
        const parts = path.split('/'),
          file = parts.pop()!
        for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true })
        const stream = await (await dir.getFileHandle(file, { create: true })).createWritable()
        await stream.write(text)
        await stream.close()
      }
      return root
    }
  }, fixtures)
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('CodyArc')
}
const tree = (page: Page, name: string) => page.getByRole('treeitem', { name, exact: true })
async function open(page: Page) {
  await page.locator('.selector').press('Enter')
  await page.getByRole('menuitem', { name: 'Open Folder' }).press('Enter')
  await tree(page, 'src').press('Enter')
  await page.getByTitle('Dismiss').click()
}
async function capture(p: Page, name: string) {
  await p.mouse.move(0, 0)
  await p.screenshot({
    path: (process.env.CODYARC_SCREENSHOTS ? 'docs/screenshots/' : 'test-results/') + name + '.png',
    animations: 'disabled',
  })
}
test('brand, real controls, themes, model and visual states', async ({ page: p }) => {
  await start(p)
  await expect(p).toHaveTitle('CodyArc')
  await expect(p.locator('link[rel=icon]')).toHaveAttribute('href', '/favicon.svg')
  const theme = p.getByTitle('Change Color Theme'),
    rail = p.locator('nav')
  await capture(p, 'welcome-dark')
  await theme.click()
  await expect(p.locator('.shell')).toHaveAttribute('data-theme', 'light')
  await capture(p, 'welcome-light')
  await p.emulateMedia({ colorScheme: 'dark' })
  await theme.click()
  await open(p)
  await capture(p, 'workspace')
  for (const n of ['App.tsx', 'styles.css', 'forecast.ts']) {
    await tree(p, n).press('Enter')
    await expect(p.locator('.tab.selected')).toContainText(n)
    await expect(p.locator('.view-lines')).toContainText(fixtures['src/' + n].slice(0, 6))
  }
  await expect(p.locator('.view-lines')).toContainText('summarize')
  await expect(tree(p, 'App.tsx').locator('svg')).toHaveClass(/sky/)
  await expect(tree(p, 'package.json').locator('svg')).toHaveClass(/amber/)
  const surface = p.locator('.monaco-editor .monaco-editor-background').first()
  await expect(surface).toHaveCSS('background-color', 'rgb(17, 19, 24)')
  await capture(p, 'editor-dark')
  await p.emulateMedia({ colorScheme: 'light' })
  await expect(surface).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await capture(p, 'editor-light')
  await p.keyboard.press('Control+Shift+BracketLeft')
  await expect(p.locator('.tab.selected')).toContainText('styles.css')
  await p.keyboard.press('Control+Shift+BracketRight')
  await expect(p.locator('.tab.selected')).toContainText('forecast.ts')
  await theme.click()
  await p.locator('footer button').click()
  await p.keyboard.press('Control+Home')
  await p.keyboard.insertText('EDIT')
  await expect(p.locator('.dirty')).toHaveCount(1)
  const current = p.locator('.monaco-editor').first()
  const original = await current.getAttribute('data-uri')
  expect(original).toContain('forecast.ts')
  await theme.click()
  await expect(current).toHaveAttribute('data-uri', original!)
  await expect(p.locator('.view-lines')).toContainText('EDIT')
  await p.locator('.view-lines').click()
  await p.keyboard.press('Control+z')
  await expect(p.locator('.dirty')).toHaveCount(0)
  await p.keyboard.press('Control+y')
  await expect(p.locator('.dirty')).toHaveCount(1)
  await p.keyboard.press('Control+z')
  await theme.click()
  await theme.click()
  await tree(p, 'forecast.ts').click({ button: 'right' })
  await expect(p.getByRole('menu')).toBeInViewport({ ratio: 1 })
  await capture(p, 'explorer-context-menu')
  await p.keyboard.press('Escape')
  await p.locator('.command').click()
  await p.getByPlaceholder('Search commands').fill('file')
  await capture(p, 'command-palette')
  await p.keyboard.press('Escape')
  await rail.getByTitle('Search').click()
  await p.getByPlaceholder('Search workspace').fill('forecast')
  await expect(p.locator('mark').first()).toBeVisible()
  await expect(p.locator('.filters small')).toContainText('files')
  await capture(p, 'search-panel')
  await rail.getByTitle('Settings').click()
  await capture(p, 'settings')
  await p.getByLabel('Theme', { exact: true }).selectOption('light')
  await expect(p.locator('.shell')).toHaveAttribute('data-theme', 'light')
  await p.reload()
  await expect(p.locator('.shell')).toHaveAttribute('data-theme', 'light')
})
test('responsive shell and keyboard controls', async ({ page: p }) => {
  await start(p)
  await open(p)
  await tree(p, 'tools').press('Enter')
  for (const file of Object.keys(fixtures).filter((f) => !f.startsWith('.'))) {
    await tree(p, file.split('/').pop()!).press('Enter')
    await expect(p.locator('.tab.selected')).toContainText(file.split('/').pop()!)
    await expect(p.locator('.view-lines .view-line:first-child span[class^=mtk]').first()).toBeVisible()
  }
  const bar = p.getByRole('separator', { name: 'Sidebar width' })
  await bar.press('ArrowRight')
  await expect(p.locator('aside')).toHaveCSS('width', '270px')
  await p.getByTitle('Toggle Sidebar').click()
  await expect(p.locator('aside')).toHaveCount(0)
  await p.getByTitle('Toggle Sidebar').click()
  for (const [width, height] of [
    [1920, 1080],
    [1600, 900],
    [1440, 900],
    [1366, 768],
    [1280, 720],
    [1024, 768],
    [819, 614],
    [683, 512],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height })
    if (width < 610) await p.getByTitle('Toggle Sidebar').click()
    expect(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          document.documentElement.scrollHeight <= innerHeight,
      ),
    ).toBeTruthy()
    await expect(p.locator('.monaco-editor').first()).toBeInViewport()
    await p.locator('.command').click()
    await expect(p.getByRole('dialog')).toBeInViewport({ ratio: 0.99 })
    await p.keyboard.press('Escape')
    if (width <= 920) await p.getByTitle('Application menu').click()
    else await p.getByRole('button', { name: 'File', exact: true }).click()
    await expect(p.getByRole('menu')).toBeInViewport({ ratio: 0.99 })
    await p.keyboard.press('Escape')
  }
})
test('previous database retains settings, handles, session and recovery', async ({ page: p }) => {
  await p.goto('/')
  await expect(p.locator('h1')).toBeVisible()
  await p.evaluate(async () => {
    const root = await (
      await navigator.storage.getDirectory()
    ).getDirectoryHandle('Legacy', { create: true })
    await root.getFileHandle('notes.txt', { create: true })
    const req = indexedDB.open('syncforge', 1)
    await new Promise<void>((resolve, reject) => {
      req.onsuccess = () => {
        const tx = req.result.transaction('data', 'readwrite'),
          store = tx.objectStore('data')
        store.put(
          { theme: 'light', fontSize: 19, fontFamily: 'Consolas', sidebarWidth: 295 },
          'settings',
        )
        store.put([{ id: 'old', handle: root, date: 123456789 }], 'recent')
        store.put({ paths: ['notes.txt'], active: 'notes.txt' }, 'session:old')
        store.put(
          { value: 'local draft', base: { value: '', bom: false, time: 1 }, date: Date.now() },
          'old/notes.txt',
        )
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      }
    })
  })
  await p.reload()
  await expect(p.locator('aside')).toHaveCSS('width', '295px')
  await expect(p.locator('.shell')).toHaveAttribute('data-theme', 'light')
  await p.locator('.recent').getByText('Legacy').click()
  await p.getByRole('button', { name: 'Recover', exact: true }).click()
  await expect(p.locator('.view-lines')).toContainText('local draft')
  await expect(p.locator('.view-lines')).toHaveCSS('font-size', '19px')
  await expect(p.locator('footer')).toContainText('unsaved')
})
