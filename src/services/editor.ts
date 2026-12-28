import { SharedDoc } from './live'
import { create } from 'zustand'
import { recoveryFile, download } from './recovery'
import { m } from './monaco'
import { ask, db, notify, put, read, reason, report, settings, tabs, workspace } from '../stores'
import type { Disk } from './filesystem'
import { Queue, debounce, language, dirty } from './queue'
let pendingLine: number | undefined
export function goToLine(line: number) {
  editor?.setPosition({ lineNumber: line, column: 1 })
  editor?.revealLineInCenter(line)
}
export function applyLine() {
  if (pendingLine) goToLine(pendingLine)
  pendingLine = undefined
}
export const position = create(() => ({ line: 1, column: 1, length: 0 }))
export let editor: m.editor.IStandaloneCodeEditor | undefined
export function attach(ed?: typeof editor) {
  editor = ed
}
export const queue = new Queue()
export function run(task: () => Promise<unknown>) {
  const id = workspace.getState().id
  queue
    .run(async () => {
      if (workspace.getState().id === id) await task()
    })
    .catch(report)
}
export const update = () => tabs.setState((s) => ({ version: s.version + 1 }))
export const docs = () => tabs.getState().docs
const present = (d: Doc) => docs().includes(d)
export const disk = (path: string) => workspace.getState().fs!.read(path, settings.getState().maximumMiB)
type Draft = { value: string; base: Disk; date: number }
export const prefix = () => workspace.getState().id + '/'
export async function drafts() {
  return (await (await db).getAllKeys('data'))
    .map(String)
    .filter((k) => k.startsWith(prefix()))
    .map((k) => k.slice(prefix().length))
}
export class Doc {
  shared?: SharedDoc
  model: m.editor.ITextModel
  view?: m.editor.ICodeEditorViewState | null
  status: 'saved' | 'unsaved' | 'error' | 'saving' | 'conflict' = 'saved'
  draft = false
  revision = 0
  blocked = false
  get bom() {
    return this.baseline.bom
  }
  get modified() {
    if (this.shared) return this.shared.pending
    return dirty(this.model.getValue(), this.baseline.value) || this.missing
  }
  auto = debounce(() => run(() => save(this, true)))
  backup = debounce(() => this.persist().catch(report))
  constructor(
    public path: string,
    public baseline: Disk,
    public missing = false,
  ) {
    this.model = this.make()
  }
  make() {
    const model = m.editor.createModel(
      this.baseline.value,
      language(this.path),
      m.Uri.from({
        scheme: 'file',
        path: '/' + prefix() + (this.baseline.version ? this.baseline.version.id + '/' : '') + this.path,
      }),
    )
    model.onDidChangeContent(() => this.changed())
    return model
  }
  changed() {
    if (this.shared) return
    this.revision++
    const previous = this.status,
      stored = this.draft
    this.draft = false
    const state = this.blocked ? this.status : this.modified ? 'unsaved' : 'saved'
    this.status = state
    this.backup(240)
    this.schedule()
    if (previous !== state || stored) update()
  }
  schedule() {
    const s = settings.getState()
    this.auto(
      !this.blocked && this.modified && s.autoSave && s.autoSaveMode === 'afterDelay'
        ? s.autoSaveDelay
        : undefined,
    )
  }
  async persist() {
    if (this.shared) return
    this.backup()
    const rev = this.revision,
      key = prefix() + this.path,
      modified = this.modified
    await put(
      key,
      modified ? { value: this.model.getValue(), base: this.baseline, date: Date.now() } : undefined,
    )
    if (present(this) && rev === this.revision) {
      this.draft = modified
      update()
    }
  }
  async relocate(path: string) {
    if (this.shared) {
      this.path = path
      update()
      return
    }
    const old = this.model,
      key = prefix() + this.path,
      value = old.getValue()
    this.path = path
    this.model = this.make()
    if (this.model.getValue() !== value) this.model.setValue(value)
    if (editor?.getModel() === old) {
      const view = editor.saveViewState()
      editor.setModel(this.model)
      editor.restoreViewState(view)
    }
    old.dispose()
    update()
    await this.persist()
    await put(key, undefined)
  }
}
export function session() {
  const { id } = workspace.getState()
  if (id)
    put('session:' + id, {
      paths: docs().map((d) => d.path),
      active: tabs.getState().active?.path,
    }).catch(report)
}
export function activate(d: Doc, line?: number) {
  if (!present(d)) return
  const prev = tabs.getState().active
  if (prev !== d && prev && editor) {
    prev.view = editor.saveViewState()
    if (settings.getState().autoSaveMode === 'onFocusChange') automatic(prev)
  }
  tabs.setState({ active: d })
  prev?.shared?.cursor()
  d.shared?.cursor()
  session()
  if (editor) {
    editor.setModel(d.model)
    if (prev !== d) editor.restoreViewState(d.view ?? null)
    editor.focus()
  }
  pendingLine = undefined
  if (line) {
    d.view = undefined
    if (editor) goToLine(line)
    else pendingLine = line
  }
}
function exportText(path: string, value: string, bom: boolean) {
  try {
    download(recoveryFile(path, value, bom))
  } catch (error) {
    report(error)
  }
}
export function downloadRecovery(d: Doc) {
  exportText(d.path, d.model.getValue(), d.bom)
}
export async function openFile(path: string, line?: number) {
  let d = docs().find((x) => x.path === path)
  if (d) {
    activate(d, line)
    await check(d)
    return
  }
  const key = prefix() + path,
    draft = await read<Draft>(key).catch(report)
  let current: Disk | undefined
  try {
    current = await disk(path)
  } catch (e) {
    if (!draft || !(e instanceof DOMException && e.name === 'NotFoundError')) throw e
  }
  let recover = false
  if (draft && draft.value !== current?.value) {
    let action
    do {
      action = await ask(
        'Recover local draft?',
        path + ' · ' + new Date(draft.date).toLocaleString(),
        ['Recover', 'Compare', 'Discard', 'Cancel'],
        {
          diff: action === 'Compare' ? [current?.value ?? '', draft.value] : undefined,
          download: () => exportText(path, draft.value, draft.base.bom),
        },
      )
      if (action === 'Discard') {
        const confirmed = await ask(
          'Discard local draft?',
          path + ' · This permanently removes your local edits. The disk file will stay unchanged.',
          ['Cancel', 'Discard'],
        )
        if (confirmed !== 'Discard') action = 'Back'
      }
    } while (action === 'Compare' || action === 'Back')
    if (action === 'Cancel') return
    recover = action === 'Recover'
  }
  if (!recover && draft) await put(key, undefined)
  if (!current && !recover) return
  d = new Doc(path, recover ? draft!.base : current!, !current)
  if (current?.collaboration && current.version && !recover) {
    const { project, user } = current.collaboration
    d.shared = new SharedDoc(d, project, current.version.id, user)
  }
  tabs.setState({ docs: [...docs(), d] })
  if (recover) {
    d.blocked = true
    d.status = 'unsaved'
    d.model.setValue(draft!.value)
    notify('Draft recovered. Save manually to apply your edits.', 'warning')
  }
  activate(d, line)
}
export function automatic(d: Doc) {
  if (settings.getState().autoSave && present(d) && d.modified && !d.blocked) run(() => save(d, true))
}
const same = (a: Disk, b: Disk) =>
  a.value === b.value &&
  a.bom === b.bom &&
  a.version?.id === b.version?.id &&
  a.version?.revision === b.version?.revision
async function reconcile(d: Doc, writing: boolean) {
  const fs = workspace.getState().fs!
  let current: Disk
  try {
    current = await disk(d.path)
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e
    d.missing = d.blocked = true
    d.status = 'conflict'
    update()
    await d.persist()
    if (
      (await ask(
        'File missing',
        d.path + ' was removed externally. Recreate from editor?',
        ['Recreate', 'Cancel'],
        { download: () => downloadRecovery(d) },
      )) !== 'Recreate'
    )
      return false
    await fs.create({ path: d.path, dir: false })
    const created = await disk(d.path)
    if (created.value || created.bom) throw Error('New file already changed. Retry Save.', { cause: e })
    return created
  }
  if (current.collaboration && current.version) {
    if (d.modified) {
      d.blocked = true
      d.status = 'conflict'
      await d.persist()
      const answer = await ask(
        'Live editing enabled',
        d.path + ' · Download your earlier changes before joining. Joining discards this draft.',
        ['Cancel', 'Discard and join'],
        { diff: [current.value, d.model.getValue()], download: () => downloadRecovery(d) },
      )
      if (answer !== 'Discard and join') return false
      await put(prefix() + d.path, undefined)
    }
    d.baseline = current
    d.blocked = d.missing = d.draft = false
    d.shared = new SharedDoc(
      d,
      current.collaboration.project,
      current.version.id,
      current.collaboration.user,
    )
    update()
    return false
  }
  if (!d.missing && same(current, d.baseline)) {
    if (!writing && !d.modified) {
      d.blocked = false
      d.status = 'saved'
    }
    return writing ? current : false
  }
  d.blocked = true
  d.status = 'conflict'
  update()
  let choice
  do {
    choice = await ask(
      fs.owner ? 'File changed on server' : 'File changed on disk',
      d.path + ' · Saved version on left, editor on right. Reload discards your edits.',
      ['Compare Changes', fs.owner ? 'Reload from Server' : 'Reload from Disk', 'Overwrite', 'Cancel'],
      {
        diff: choice === 'Compare Changes' ? [current.value, d.model.getValue()] : undefined,
        download: () => downloadRecovery(d),
      },
    )
  } while (choice === 'Compare Changes')
  if (choice === 'Reload from Disk' || choice === 'Reload from Server') {
    d.baseline = current
    d.missing = d.blocked = false
    d.model.setValue(current.value)
    d.status = 'saved'
    await d.persist()
    return false
  }
  if (
    choice !== 'Overwrite' ||
    (await ask(fs.owner ? 'Overwrite server version?' : 'Overwrite disk version?', d.path, [
      'Overwrite',
      'Cancel',
    ])) !== 'Overwrite'
  )
    return false
  if (!same(current, await disk(d.path))) throw Error('File changed again. Retry Save.')
  return current
}
export async function save(d: Doc, auto = false, inspect = false) {
  if (d.shared) return inspect ? !d.shared.pending : d.shared.save()
  if (!present(d) || (auto && d.blocked)) return false
  if (!inspect) d.auto()
  try {
    const expected = await reconcile(d, !inspect && d.modified)
    if (!expected) return !d.modified && d.status !== 'conflict'
    const value = d.model.getValue(),
      bom = d.bom
    d.status = 'saving'
    update()
    const fs = workspace.getState().fs!
    const output = (bom ? '\uFEFF' : '') + value
    const version = expected.version
      ? await fs.write(d.path, output, expected)
      : await fs.write(d.path, output)
    d.baseline = { value, bom, time: Date.now(), ...(version ? { version } : {}) }
    d.missing = d.blocked = false
    d.status = d.modified ? 'unsaved' : 'saved'
    d.schedule()
    await d.persist().catch(report)
    return true
  } catch (e) {
    d.status = 'error'
    d.blocked = true
    if (e instanceof DOMException && e.name === 'NotAllowedError')
      workspace.setState({ permission: 'denied' })
    notify(d.path + ' · ' + reason(e), 'error', () => run(() => save(d)))
    await d.persist().catch(report)
    return false
  } finally {
    update()
  }
}
export async function check(d: Doc) {
  if (present(d) && !d.blocked) await save(d, false, true)
}
export async function saveAll(list = docs()) {
  let ok = true
  for (const d of list) if (present(d) && d.modified && !(await save(d))) ok = false
  return ok
}
export async function guard(list: Doc[]) {
  for (const doc of list) {
    if (doc.shared?.pending && !(await doc.shared.save())) {
      const choice = await ask(
        'Waiting for synchronization',
        doc.path +
          ' · Download a copy before closing. Pending edits will be retried on reopening this file.',
        doc.draft ? ['Cancel', 'Keep locally'] : ['Cancel'],
        { download: () => downloadRecovery(doc) },
      )
      if (choice !== 'Keep locally') return false
    }
  }
  const changed = list.filter((d) => !d.shared && d.modified)
  if (!changed.length) return true
  const yes = changed.length === 1 ? 'Save' : 'Save All'
  const result = await ask('Unsaved changes', changed.map((d) => d.path).join(', '), [
    yes,
    "Don't Save",
    'Cancel',
  ])
  return (
    result === "Don't Save" ||
    (result === yes && (await saveAll(changed)) && !list.some((d) => d.modified))
  )
}
export async function closeDocs(list: Doc[], force = false, remember = false) {
  list = list.filter(present)
  if (!force && !(await guard(list))) return false
  const kept = docs().filter((d) => !list.includes(d))
  if (list.includes(tabs.getState().active!)) {
    editor?.setModel(null)
    tabs.setState({ active: undefined })
    if (kept.length) activate(kept.at(-1)!)
  }
  tabs.setState({ docs: kept })
  for (const d of list) {
    d.auto()
    d.backup()
    d.shared?.dispose()
    d.model.dispose()
    await put(prefix() + d.path, undefined).catch(report)
  }
  if (!remember) session()
  return true
}
