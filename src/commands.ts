import { version } from '../package.json'
import {
  ask,
  defaults,
  explorer,
  layout,
  panel,
  refresh,
  report,
  settings,
  tabs,
  workspace,
} from './stores'
import {
  activate,
  check,
  automatic,
  closeDocs,
  docs,
  downloadRecovery,
  editor,
  openFile,
  run,
  save,
  saveAll,
} from './services/editor'
import { choose, inline, inspect, leave, paste, remove } from './services/workspace'
import { supported } from './services/filesystem'
export const menus = {
  File: [
    'New File',
    'New Folder',
    'Open Folder',
    'Open Recent',
    'Export Workspace ZIP',
    'Reconnect Folder',
    'Save',
    'Save All',
    'Download Recovery Copy',
    'Auto Save',
    'Close Editor',
    'Close Folder',
  ],
  Edit: ['Undo', 'Redo', 'Cut', 'Copy', 'Paste', 'Find', 'Replace'],
  Selection: ['Select All', 'Add Next Occurrence', 'Expand Selection'],
  View: [
    'Explorer',
    'Search',
    'Quick Open',
    'Toggle Sidebar',
    'Command Palette',
    'Next Tab',
    'Previous Tab',
    'Toggle Minimap',
    'Toggle Word Wrap',
    'Settings',
  ],
  Help: ['Keyboard Shortcuts', 'About CodyArc', 'Browser Compatibility'],
}
export const tabItems = [
  'Close Editor',
  'Close Other Tabs',
  'Close Tabs to the Right',
  'Close Saved Tabs',
  'Close All Tabs',
]
export const creation = ['New File', 'New Folder', 'Refresh']
export const clipboard = ['Cut Entry', 'Copy Entry', 'Paste Entry']
export const shortcuts: Record<string, string> = {
  'Next Tab': 'Ctrl+Shift+]',
  'Previous Tab': 'Ctrl+Shift+[',
  Save: 'Ctrl+S',
  'Save All': 'Ctrl+K S',
  'Quick Open': 'Ctrl+P',
  'Command Palette': 'Ctrl+Shift+P',
  'Toggle Sidebar': 'Ctrl+B',
  Explorer: 'Ctrl+Shift+E',
  Search: 'Ctrl+Shift+F',
  Find: 'Ctrl+F',
  Replace: 'Ctrl+H',
  Undo: 'Ctrl+Z',
  Redo: 'Ctrl+Shift+Z',
  'Select All': 'Ctrl+A',
  Rename: 'F2',
  Delete: 'Delete',
  Cut: 'Ctrl+X',
  Copy: 'Ctrl+C',
  Paste: 'Ctrl+V',
  'Cut Entry': 'Ctrl+X',
  'Copy Entry': 'Ctrl+C',
  'Paste Entry': 'Ctrl+V',
  Settings: 'Ctrl+,',
}
export const compatibility =
  'Use desktop Chrome or Edge over HTTPS or localhost. Select a folder and grant read and write access.'
export function menu(items: string[], x: number, y: number) {
  layout.setState({ menu: { items, x, y } })
}
const action = (id: string) => () => {
  editor?.focus()
  editor?.trigger('menu', id, null)
}
const popup = (name: string) => () => layout.setState({ popup: name })
const toggle = (key: 'autoSave' | 'sidebarVisible' | 'minimap') => () =>
  settings.setState((s) => ({ [key]: !s[key] }))
const close = (filter: (i: number) => boolean) => () =>
  run(() => closeDocs(docs().filter((_, i) => filter(i))))
const active = () => tabs.getState().active!
const selected = () => explorer.getState().selected
function cycleTab(delta: number) {
  const all = docs()
  if (!all.length) return
  const next = all[(all.indexOf(active()) + delta + all.length) % all.length]
  activate(next)
  run(() => check(next))
}
export const commands: Record<string, () => unknown> = {
  'Next Tab': () => cycleTab(1),
  'Previous Tab': () => cycleTab(-1),
  'Open Folder': () => choose(),
  'Reconnect Folder': async () => {
    const fs = workspace.getState().fs
    if (!fs) return
    try {
      const permission = await fs.permission(true)
      if (fs !== workspace.getState().fs) return
      workspace.setState({ permission })
      if (permission !== 'granted')
        throw Error('Access denied. Restore file access in browser settings and try again.')
      refresh()
      run(() => ask('Access restored', 'Use Save to retry any failed writes.'))
    } catch (error) {
      report(error)
    }
  },
  'Open Recent': popup('Open Recent'),
  'Export Workspace ZIP': popup('Export Workspace ZIP'),
  'Close Folder': () => run(leave),
  'New File': () => inline('New File'),
  'New Folder': () => inline('New Folder'),
  Rename: () => inline('Rename'),
  Delete: () => run(remove),
  Open: () => {
    const p = selected().path
    run(() => openFile(p))
  },
  'Copy Relative Path': () => navigator.clipboard.writeText(selected().path).catch(report),
  'Copy Entry': () => explorer.setState({ clip: { entry: selected(), cut: false } }),
  'Cut Entry': () => explorer.setState({ clip: { entry: selected(), cut: true } }),
  'Paste Entry': () => run(paste),
  Refresh: () => {
    refresh()
    run(inspect)
  },
  'Collapse All': () => explorer.setState({ expanded: [''] }),
  Save: () => {
    const d = active()
    run(() => save(d))
  },
  'Save All': () => run(() => saveAll()),
  'Download Recovery Copy': () => downloadRecovery(active()),
  'Auto Save': () => {
    toggle('autoSave')()
    editor?.focus()
  },
  'Close Editor': () => {
    const d = active()
    run(() => closeDocs([d]))
  },
  'Close Other Tabs': close((i) => docs()[i] !== active()),
  'Close Tabs to the Right': close((i) => i > docs().indexOf(active())),
  'Close Saved Tabs': close((i) => !docs()[i].modified),
  'Close All Tabs': close(() => true),
  Undo: () => (active()?.shared ? active().shared!.history(false) : action('undo')()),
  Redo: () => (active()?.shared ? active().shared!.history(true) : action('redo')()),
  Cut: action('editor.action.clipboardCutAction'),
  Copy: action('editor.action.clipboardCopyAction'),
  Paste: async () => {
    try {
      const text = await navigator.clipboard.readText()
      editor?.focus()
      editor?.trigger('menu', 'paste', { text })
    } catch (e) {
      report(e)
    }
  },
  Find: action('actions.find'),
  Replace: action('editor.action.startFindReplaceAction'),
  'Select All': action('editor.action.selectAll'),
  'Add Next Occurrence': action('editor.action.addSelectionToNextFindMatch'),
  'Expand Selection': action('editor.action.smartSelect.expand'),
  Explorer: () => panel('Explorer'),
  Search: () => panel('Search'),
  Settings: () => panel('Settings'),
  'Quick Open': popup('Quick Open'),
  'Command Palette': popup('Command Palette'),
  'Toggle Sidebar': toggle('sidebarVisible'),
  'Toggle Minimap': toggle('minimap'),
  'Toggle Word Wrap': () => settings.setState((s) => ({ wordWrap: s.wordWrap === 'on' ? 'off' : 'on' })),
  'Change Color Theme': () =>
    settings.setState((s) => ({
      theme: s.theme === 'dark' ? 'light' : s.theme === 'light' ? 'system' : 'dark',
    })),
  'Reset Settings': () =>
    run(async () => {
      if (
        (await ask('Reset settings?', 'Restore all preferences to defaults.', ['Reset', 'Cancel'])) ===
        'Reset'
      )
        settings.setState(defaults)
    }),
  'Keyboard Shortcuts': popup('Keyboard Shortcuts'),
  'Browser Compatibility': () => run(() => ask('Browser compatibility', compatibility)),
  'About CodyArc': () =>
    run(() =>
      ask(
        'CodyArc P' + version,
        'Standalone Local Code Editor · S6 project 1433\nCode. Connect. Create.',
      ),
    ),
}
export function enabled(name: string) {
  const w = workspace.getState(),
    e = selected()
  if (name === 'Next Tab' || name === 'Previous Tab') return docs().length > 1
  if (name === 'Export Workspace ZIP') return !!w.fs && !w.fs.sharedMember
  if (
    w.fs?.readonly &&
    [
      'New File',
      'New Folder',
      'Rename',
      'Delete',
      'Cut Entry',
      'Paste Entry',
      'Save',
      'Save All',
    ].includes(name)
  )
    return false
  if (name === 'Reconnect Folder') return !!w.fs?.local
  if (name === 'Open Folder') return supported
  if (name === 'Open Recent') return supported && !!w.recent.length
  if (
    [
      ...menus.Edit,
      ...menus.Selection,
      ...tabItems,
      'Save',
      'Save All',
      'Download Recovery Copy',
    ].includes(name)
  )
    return !!active()
  if (['Rename', 'Delete', 'Copy Relative Path', 'Copy Entry', 'Cut Entry'].includes(name))
    return !!w.fs && !!e.path
  if (name === 'Open') return !!w.fs && !e.dir
  if (name === 'Paste Entry') return !!w.fs && !!explorer.getState().clip
  if ([...creation, 'Reconnect Folder', 'Close Folder', 'Quick Open', 'Collapse All'].includes(name))
    return !!w.fs
  return true
}
export function execute(name: string) {
  layout.setState({ menu: undefined, popup: undefined })
  if (enabled(name)) commands[name]?.()
}
let chord = 0
export function keys(e: KeyboardEvent) {
  if (document.querySelector('dialog[open]') || e.altKey) return
  if (e.key === 'Escape') {
    layout.setState({ menu: undefined, popup: undefined })
    return
  }
  if (
    active()?.shared &&
    editor?.hasTextFocus() &&
    (e.ctrlKey || e.metaKey) &&
    ['z', 'y'].includes(e.key.toLowerCase())
  ) {
    e.preventDefault()
    e.stopPropagation()
    active().shared!.history(e.shiftKey || e.key.toLowerCase() === 'y')
    return
  }
  const target = e.target as HTMLElement,
    tree = target.closest('[role=tree]') && !target.matches('input')
  const key =
    (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') +
    (e.shiftKey ? 'Shift+' : '') +
    (e.shiftKey && e.code === 'BracketRight'
      ? ']'
      : e.shiftKey && e.code === 'BracketLeft'
        ? '['
        : e.key.length === 1
          ? e.key.toUpperCase()
          : e.key)
  if (key === 'Ctrl+K') {
    chord = Date.now()
    e.preventDefault()
    return
  }
  const name =
    key === 'F1'
      ? 'Command Palette'
      : Date.now() - chord < 1500 && key === 'S'
        ? 'Save All'
        : Object.keys(shortcuts).find(
            (n) =>
              shortcuts[n] === key &&
              (![...clipboard, 'Rename', 'Delete'].includes(n) || tree) &&
              ((!menus.Edit.includes(n) && n !== 'Select All') ||
                (!tree && !target.closest('input,textarea,.monaco-editor'))),
          )
  if (name && enabled(name)) {
    e.preventDefault()
    e.stopPropagation()
    execute(name)
  }
}
export function listen() {
  window.addEventListener('keydown', keys, true)
  window.addEventListener('beforeunload', (e) => {
    if (docs().some((d) => d.modified)) {
      e.preventDefault()
      e.returnValue = true
    }
  })
  window.addEventListener('blur', () => {
    if (settings.getState().autoSaveMode === 'onWindowChange') docs().forEach(automatic)
  })
  window.addEventListener('focus', () => run(inspect))
}
