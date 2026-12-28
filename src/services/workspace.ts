import {
  ask,
  explorer,
  notify,
  panel,
  put,
  read,
  refresh,
  report,
  settings,
  validate,
  workspace,
  type Recent,
} from '../stores'
import { Local, pick, base, parent, join, within, type Entry } from './filesystem'
import {
  activate,
  check,
  closeDocs,
  docs,
  drafts,
  guard,
  openFile,
  prefix,
  run,
  session,
} from './editor'
export async function init() {
  try {
    settings.setState(validate((await read('settings')) ?? {}))
    workspace.setState({ recent: (await read('recent')) ?? [] })
  } catch (e) {
    report(e)
  }
  settings.subscribe((s, prev) => {
    put('settings', s).catch(report)
    if (
      s.autoSave !== prev.autoSave ||
      s.autoSaveDelay !== prev.autoSaveDelay ||
      s.autoSaveMode !== prev.autoSaveMode
    )
      docs().forEach((d) => d.schedule())
  })
}
async function remember(recent: Recent[]) {
  workspace.setState({ recent })
  await put('recent', recent).catch(report)
}
export const forget = (id: string) => remember(workspace.getState().recent.filter((r) => r.id !== id))
export function choose(recent?: Recent) {
  const handle = recent ? Promise.resolve(recent.handle) : pick()
  handle
    .then(async (h) => {
      const fs = new Local(h),
        permission = await fs.permission(true)
      if (permission !== 'granted') {
        run(async () => {
          if (
            (await ask('Permission required', 'Grant read and write access to reopen this folder.', [
              'Reconnect',
              'Cancel',
            ])) === 'Reconnect'
          )
            choose(recent)
        })
        return
      }
      run(async () => {
        const list = workspace.getState().recent
        let id = recent?.id
        for (const r of list)
          if (await r.handle.isSameEntry(h)) {
            id = r.id
            break
          }
        id ??= crypto.randomUUID()
        await fs.list('')
        if (!(await leave())) return
        workspace.setState({ fs, id, permission, busy: 'Opening…' })
        try {
          await remember([{ handle: h, id, date: Date.now() }, ...list.filter((r) => r.id !== id)])
          panel('Explorer')
          const saved = await read<{ paths: string[]; active?: string }>('session:' + id)
          for (const p of new Set([
            ...(saved?.paths ?? []),
            ...(await drafts().catch((e) => {
              report(e)
              return []
            })),
          ]))
            await openFile(p).catch(report)
          const active = docs().find((d) => d.path === saved?.active)
          if (active) activate(active)
          notify('Opened ' + h.name, 'success')
        } finally {
          workspace.setState({ busy: '' })
        }
      })
    })
    .catch((e) => {
      if (e.name !== 'AbortError') report(e)
    })
}
export async function leave() {
  session()
  if (!(await closeDocs(docs(), false, true))) return false
  workspace.setState({ id: '', fs: undefined, permission: '' })
  explorer.setState(explorer.getInitialState(), true)
  return true
}
export function reveal(e: Entry) {
  panel('Explorer')
  const expanded = new Set(explorer.getState().expanded)
  let p = e.dir ? e.path : parent(e.path)
  while (p) {
    expanded.add(p)
    p = parent(p)
  }
  expanded.add('')
  explorer.setState({ selected: e, expanded: [...expanded] })
}
export function target(e = explorer.getState().selected) {
  return e.dir ? e.path : parent(e.path)
}
export function inline(mode: string) {
  const e = explorer.getState().selected,
    path = mode === 'Rename' ? parent(e.path) : target()
  reveal({ path, dir: true })
  explorer.setState({ selected: e, inline: { mode, path } })
}
export async function submit(name: string) {
  const { inline: i, selected } = explorer.getState()
  if (!i) return
  const e = { path: join(i.path, name), dir: i.mode === 'New Folder' }
  explorer.setState({ inline: undefined })
  if (i.mode === 'Rename') {
    if (e.path !== selected.path) await transfer(selected, e.path, true)
    return
  }
  await workspace.getState().fs!.create(e)
  refresh()
  reveal(e)
  if (!e.dir) await openFile(e.path)
}
export async function transfer(e: Entry, path: string, move: boolean) {
  const fs = workspace.getState().fs!
  if (move && e.path === path) return
  const saved = await drafts()
  if (saved.some((p) => within(p, path))) throw Error('A recovery draft exists at this destination.')
  workspace.setState({ busy: 'Preparing transfer…' })
  try {
    await fs.transfer(e, path, move, (busy) => workspace.setState({ busy }))
    if (move) {
      for (const d of docs())
        if (within(d.path, e.path)) await d.relocate(path + d.path.slice(e.path.length))
      for (const p of saved.filter((p) => within(p, e.path))) {
        const k = prefix() + p,
          v = await read(k)
        if (v) {
          await put(prefix() + path + p.slice(e.path.length), v)
          await put(k, undefined)
        }
      }
      session()
      explorer.setState({ clip: undefined })
    }
    reveal({ ...e, path })
    notify((move ? 'Moved to ' : 'Copied to ') + path, 'success')
  } finally {
    refresh()
    workspace.setState({ busy: '' })
  }
}
export function paste() {
  const clip = explorer.getState().clip!
  return transfer(clip.entry, join(target(), base(clip.entry.path)), clip.cut)
}
export async function remove() {
  const e = explorer.getState().selected
  if (!e.path) return
  const affected = docs().filter((d) => within(d.path, e.path))
  if (
    (await ask(
      'Permanently delete?',
      e.path +
        (e.dir ? ' and all its contents, including hidden and excluded files' : '') +
        ' cannot be recovered from the recycle bin.',
      ['Delete', 'Cancel'],
    )) !== 'Delete' ||
    !(await guard(affected))
  )
    return
  if (
    settings.getState().confirmDelete &&
    e.dir &&
    (await ask('Delete folder and contents?', e.path, ['Delete All', 'Cancel'])) !== 'Delete All'
  )
    return
  workspace.setState({ busy: 'Deleting…' })
  try {
    await workspace.getState().fs!.remove(e.path, e)
    await closeDocs(affected, true)
    explorer.setState({ clip: undefined, selected: { path: parent(e.path), dir: true } })
  } finally {
    workspace.setState({ busy: '' })
    refresh()
  }
}
export async function inspect() {
  for (const d of docs()) await check(d)
}
