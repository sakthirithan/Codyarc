import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

const publicAssets = [
  'favicon.svg',
  'branding/app-192.png',
  'branding/app-512.png',
  'manifest.webmanifest',
]
export function offlineShell(): Plugin {
  return {
    name: 'codyarc-offline-shell',
    apply: 'build',
    enforce: 'post',
    async writeBundle(options, bundle) {
      if (!options.dir || !bundle['index.html']) return
      const dir = options.dir
      // Only include named public files and code, fonts and styles emitted by this build.
      const files = [
        'index.html',
        ...publicAssets,
        ...Object.keys(bundle)
          .filter((path) => /^assets\/[\w.-]+\.(?:js|css|woff2?|ttf)$/.test(path))
          .sort(),
      ]
      const assets = await Promise.all(
        files.map(async (file) => {
          const bytes = await readFile(resolve(dir, file))
          const integrity = 'sha256-' + createHash('sha256').update(bytes).digest('base64')
          return ['/' + file, integrity]
        }),
      )
      const worker = await readFile(resolve('build/shell-worker.js'), 'utf8')
      const revision = createHash('sha256')
        .update(JSON.stringify(assets))
        .update(worker)
        .digest('hex')
        .slice(0, 24)
      await writeFile(
        resolve(dir, 'sw.js'),
        `const shell=${JSON.stringify({ revision, assets })}\n` + worker,
      )
    },
  }
}
