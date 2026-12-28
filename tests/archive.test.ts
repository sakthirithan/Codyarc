import { planSnapshot } from '../src/services/archive'
import { expect, it, vi } from 'vitest'
import { buildArchive, scanArchive, validateArchivePath } from '../src/services/archive'

it.each([
  '../x',
  'a/../../b',
  '/absolute',
  'dir//x',
  'a\\..\\x',
  'C:/project',
  'a/b:stream',
  'AUX.txt',
  'a\u202Ex',
  'a/．．/b',
  'a／b',
  'x\u0000y',
  'a/'.repeat(35) + 'b',
])('rejects nonportable path %s', (path) => {
  expect(() => validateArchivePath(path)).toThrow()
})

function directory(names: string[], size = 1) {
  const getFile = vi.fn(async () => ({ size }))
  const root = {
    async *entries() {
      for (const name of names) yield [name, { kind: 'file', getFile }]
    },
  } as unknown as FileSystemDirectoryHandle
  return { root, getFile }
}
it('skips sensitive names before file access', async () => {
  const { root, getFile } = directory([
    '.env.local',
    'id_rsa',
    'a.pem',
    '.GIT',
    'credentials.json',
    '.npmrc',
    'data.txt',
    'hello.js',
  ])
  const plan = await scanArchive(root, 'data.txt', new AbortController().signal, vi.fn())
  expect(plan.warnings).toHaveLength(6)
  expect(plan.excluded).toEqual(['data.txt'])
  expect(getFile).toHaveBeenCalledTimes(1)
  expect(plan.items[0].path).toBe('hello.js')
})
it('rejects ambiguous names and files over the memory bound', async () => {
  const signal = new AbortController().signal
  await expect(scanArchive(directory(['A', 'a']).root, '', signal, vi.fn())).rejects.toThrow('Ambiguous')
  await expect(scanArchive(directory(['a'], 67108865).root, '', signal, vi.fn())).rejects.toThrow(
    '64 MiB',
  )
})
it('never publishes partial results after cancellation or a stale file error', async () => {
  const c = new AbortController()
  const plan = await scanArchive(directory(['file']).root, '', c.signal, vi.fn())
  plan.items[0].file = {
    size: 1,
    slice: () => {
      throw Error('changed')
    },
  } as unknown as File
  await expect(buildArchive(plan, c.signal, vi.fn())).rejects.toThrow('changed')
  c.abort()
  await expect(scanArchive(directory(['a']).root, '', c.signal, vi.fn())).rejects.toMatchObject({
    name: 'AbortError',
  })
  await expect(buildArchive(plan, c.signal, vi.fn())).rejects.toMatchObject({ name: 'AbortError' })
})

it('filters protected paths and folders in project snapshots', () => {
  const entries = [
    { path: 'app/empty', dir: true, text: '' },
    { path: '.ssh/id', dir: false, text: 'never' },
    { path: 'dist/bundle.js', dir: false, text: 'never' },
    { path: 'demo.txt', dir: false, text: 'αβ' },
  ]
  const plan = planSnapshot(entries, 'dist')
  expect(plan.warnings).toEqual(['.ssh/id'])
  expect(plan.excluded).toEqual(['dist/bundle.js'])
  expect(plan.items.map((x) => x.path)).toEqual(['app/empty', 'demo.txt'])
  expect(plan.bytes).toBe(4)
  expect(() => planSnapshot([{ ...entries[3], path: '../file' }], '')).toThrow()
})
