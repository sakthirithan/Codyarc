import { beforeEach, it, expect, vi } from 'vitest'
import { Doc, save, saveAll, queue, closeDocs } from '../src/services/editor'
import { dialog, settings, tabs, workspace } from '../src/stores'
import type { Provider } from '../src/services/filesystem'
vi.mock('idb', () => ({ openDB: async () => ({ put: vi.fn(), delete: vi.fn() }) }))
vi.mock('../src/services/monaco', () => ({
  m: {
    Uri: { from: vi.fn() },
    editor: {
      createModel: (v: string) => {
        let changed: () => void
        return {
          getValue: () => v,
          setValue: (s: string) => {
            v = s
            changed()
          },
          onDidChangeContent: (f: () => void) => (changed = f),
          dispose: vi.fn(),
        }
      },
    },
  },
}))
const disk = new Map<string, string>()
const write = vi.fn(async (path: string, value: string) => {
  disk.set(path, value)
})
const fs = {
  read: async (path: string) => ({ value: disk.get(path) ?? '', bom: false, time: 1 }),
  write,
} as unknown as Provider
function open(path: string) {
  const d = new Doc(path, { value: '', time: 1, bom: false })
  tabs.setState((s) => ({ docs: [...s.docs, d] }))
  d.model.setValue('edit')
  return d
}
beforeEach(() => {
  disk.clear()
  write.mockClear()
  tabs.setState({ docs: [] })
  settings.setState({ autoSave: false })
  workspace.setState({ id: 'unit', fs })
})
it('serializes manual and automatic writes and tracks edits during I/O', async () => {
  const d = open('a')
  write.mockImplementationOnce(async (p, v) => {
    d.model.setValue('latest')
    disk.set(p, v)
  })
  const first = queue.run(() => save(d, true))
  const next = queue.run(() => save(d))
  await first
  expect(d.modified).toBe(true)
  await next
  expect(write.mock.calls).toEqual([
    ['a', 'edit'],
    ['a', 'latest'],
  ])
  expect(d.modified).toBe(false)
})
it('continues Save All after a denied write and keeps failed changes', async () => {
  const a = open('a'),
    b = open('b')
  write.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'))
  expect(await saveAll()).toBe(false)
  expect(a.status).toBe('error')
  expect(a.modified).toBe(true)
  expect(b.status).toBe('saved')
  await save(a, true)
  expect(write).toHaveBeenCalledTimes(2)
  await save(a)
  expect(a.modified).toBe(false)
})
it('checks disk again after overwrite confirmation', async () => {
  const a = open('a')
  disk.set('a', 'other')
  const saving = save(a)
  await vi.waitFor(() => expect(dialog.getState().current?.title).toContain('changed'))
  dialog.getState().current!.resolve('Overwrite')
  await vi.waitFor(() => expect(dialog.getState().current?.title).toContain('Overwrite'))
  disk.set('a', 'third')
  dialog.getState().current!.resolve('Overwrite')
  expect(await saving).toBe(false)
  expect(write).not.toHaveBeenCalled()
  expect(a.modified).toBe(true)
})
it('ignores obsolete queued writes after closure', async () => {
  const a = open('a')
  await closeDocs([a], true)
  expect(await save(a, true)).toBe(false)
  expect(write).not.toHaveBeenCalled()
})
