import { create } from 'zustand'
import { openDB } from 'idb'
import type { Provider, Entry } from './services/filesystem'
import type { Doc } from './services/editor'
export const db = openDB('syncforge', 1, {
  upgrade(db) {
    db.createObjectStore('data')
  },
})
export async function read<T>(key: string): Promise<T | undefined> {
  return (await db).get('data', key)
}
export async function put(key: string, value: unknown) {
  const d = await db
  if (value === undefined) await d.delete('data', key)
  else await d.put('data', value, key)
}
export const defaults = {
  theme: 'dark',
  fontFamily: '"JetBrains Mono", "Cascadia Code", Consolas, monospace',
  fontSize: 14,
  fontWeight: '400',
  lineHeight: 0,
  tabSize: 4,
  insertSpaces: true,
  wordWrap: 'off',
  minimap: true,
  lineNumbers: 'on',
  cursorStyle: 'line',
  renderWhitespace: 'selection',
  bracketColors: true,
  autoSave: true,
  autoSaveMode: 'afterDelay',
  autoSaveDelay: 1000,
  sidebarWidth: 260,
  sidebarVisible: true,
  showHiddenFiles: true,
  confirmDelete: true,
  explorerExclusions: '',
  searchExclusions: '.git,node_modules,dist,build,.next,coverage',
  maximumMiB: 5,
}
export type Key = keyof typeof defaults
export const choices: Partial<Record<Key, string[]>> = {
  theme: ['dark', 'light', 'system'],
  fontWeight: ['300', '400', '500', '600', '700'],
  wordWrap: ['on', 'off'],
  lineNumbers: ['on', 'off', 'relative'],
  cursorStyle: ['line', 'block', 'underline'],
  renderWhitespace: ['none', 'selection', 'all', 'boundary'],
  autoSaveMode: ['afterDelay', 'onFocusChange', 'onWindowChange'],
}
export const limits: Partial<Record<Key, number[]>> = {
  fontSize: [8, 48],
  tabSize: [1, 16],
  lineHeight: [0, 80],
  autoSaveDelay: [100, 60000],
  sidebarWidth: [190, 700],
  maximumMiB: [1, 50],
}
export function validate(data: Partial<typeof defaults>) {
  const result = { ...defaults }
  for (const k of Object.keys(defaults) as Key[]) {
    const v = data[k],
      range = limits[k]
    if (
      typeof v !== typeof defaults[k] ||
      (choices[k] && !choices[k]?.includes(String(v))) ||
      (range && (!Number.isInteger(v) || Number(v) < range[0] || Number(v) > range[1])) ||
      (k === 'fontFamily' && !String(v).trim())
    )
      continue
    Object.assign(result, { [k]: v })
  }
  return result
}
export const settings = create(() => defaults)
export type Recent = { id: string; handle: FileSystemDirectoryHandle; date: number }
export const workspace = create<{
  fs?: Provider
  id: string
  recent: Recent[]
  busy: string
  permission: string
}>(() => ({ id: '', recent: [], busy: '', permission: '' }))
export const explorer = create<{
  selected: Entry
  expanded: string[]
  revision: number
  clip?: { entry: Entry; cut: boolean }
  inline?: { mode: string; path: string }
}>(() => ({ selected: { path: '', dir: true }, expanded: [''], revision: 0 }))
export const tabs = create<{ docs: Doc[]; active?: Doc; version: number }>(() => ({
  docs: [],
  version: 0,
}))
export const layout = create<{
  panel: string
  popup?: string
  menu?: { items: string[]; x: number; y: number }
}>(() => ({ panel: 'Explorer' }))
type Dialog = {
  title: string
  message: string
  actions: string[]
  diff?: string[]
  download?: () => void
  resolve: (s: string) => void
}
export const dialog = create<{ current?: Dialog }>(() => ({}))
export function ask(
  title: string,
  message: string,
  actions = ['OK'],
  options: Pick<Dialog, 'diff' | 'download'> = {},
) {
  return new Promise<string>((resolve) =>
    dialog.setState({
      current: {
        title,
        message,
        actions,
        ...options,
        resolve: (s) => {
          dialog.setState({ current: undefined })
          resolve(s)
        },
      },
    }),
  )
}
export const notices = create<{ items: { message: string; kind: string; retry?: () => void }[] }>(
  () => ({ items: [] }),
)
export function notify(message: string, kind = 'info', retry?: () => void) {
  const item = { message, kind, retry }
  notices.setState((s) => ({ items: [...s.items.slice(-4), item] }))
  if (kind !== 'error') setTimeout(() => dismiss(item), 4500)
}
export function dismiss(item: object) {
  notices.setState((s) => ({ items: s.items.filter((i) => i !== item) }))
}
export function report(e: unknown) {
  notify(reason(e), 'error')
}
export function reason(e: unknown) {
  const names: Record<string, string> = {
    NotAllowedError: 'Permission denied. Reconnect the folder and retry.',
    NotFoundError: 'Entry no longer exists. Refresh the explorer.',
    SecurityError: 'Use a secure window and grant access.',
    QuotaExceededError: 'Storage is full.',
    InvalidModificationError: 'Invalid destination or non-empty directory.',
    NoModificationAllowedError: 'Entry locked or read-only.',
    TypeMismatchError: 'Another entry has this name.',
    AbortError: 'Operation interrupted.',
  }
  return e instanceof Error || e instanceof DOMException ? names[e.name] || e.message : String(e)
}
export function panel(name: string) {
  layout.setState({ panel: name })
  settings.setState({ sidebarVisible: true })
}
export const refresh = () => explorer.setState((s) => ({ revision: s.revision + 1 }))
