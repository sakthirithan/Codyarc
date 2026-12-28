import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { DiffEditor } from '@monaco-editor/react'
import { base, parent } from '../services/filesystem'
import {
  X,
  CircleAlert,
  CircleCheck,
  Info,
  TriangleAlert,
  FolderOpen,
  FilePlus,
  FolderPlus,
  Clipboard,
  Scissors,
  Copy,
  Pencil,
  Trash2,
  Save,
  RefreshCw,
  ChevronRight,
  Command,
  Settings,
  Search,
} from 'lucide-react'
import { commands, enabled, execute, shortcuts, menus, menu } from '../commands'
import { ask, dialog, dismiss, layout, notices, settings } from '../stores'
import { WorkspaceZip } from '../features/WorkspaceZip'
import { Recent } from '../features/Welcome'
import { useSearch } from '../features/Tools'
import { openFile, run } from '../services/editor'
import { FileIcon } from '../components/FileIcon'
const icons: Record<string, typeof X> = {
  'New File': FilePlus,
  'New Folder': FolderPlus,
  'Open Folder': FolderOpen,
  Open: FolderOpen,
  Copy,
  'Copy Relative Path': Copy,
  Cut: Scissors,
  Paste: Clipboard,
  Rename: Pencil,
  Delete: Trash2,
  Save,
  Refresh: RefreshCw,
  Settings,
  Search,
}
const groups: Record<string, string[]> = menus
const category = (n: string) => Object.keys(groups).find((key) => groups[key].includes(n)) ?? 'Workspace'
function CommandIcon({ name }: { name: string }) {
  const Icon = icons[name.replace(' Entry', '')] ?? Command
  return <Icon size={15} />
}
function Modal({ children, title, cancel }: { children: ReactNode; title: string; cancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    el.showModal()
    el.querySelector<HTMLInputElement>('input')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      className={
        ['Command Palette', 'Quick Open', 'Keyboard Shortcuts'].includes(title) ? 'palette' : ''
      }
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        cancel()
      }}
      onClick={(e) => {
        if (e.target === ref.current) cancel()
      }}
    >
      <div className="modal">
        <h3>
          {title.startsWith('CodyArc') && <img src="/favicon.svg" width={26} alt="" />}
          {title}
          <button title="Close" className="ml-auto" onClick={cancel}>
            <X />
          </button>
        </h3>
        {children}
      </div>
    </dialog>
  )
}
const hide = () => layout.setState({ menu: undefined, popup: undefined })
function Palette({ name }: { name: string }) {
  const [q, set] = useState(''),
    [index, select] = useState(0),
    quick = name === 'Quick Open'
  const { hits, status } = useSearch(quick ? q : '', quick)
  const items = quick
    ? hits.map((h) => h.path)
    : Object.keys(name === 'Keyboard Shortcuts' ? shortcuts : commands)
        .filter((n) => (category(n) + ' ' + n).toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => Number(enabled(b)) - Number(enabled(a)))
  function launch(n: string) {
    if (!quick && !enabled(n)) return
    if (quick) {
      hide()
      run(() => openFile(n))
    } else execute(n)
  }
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
  }, [index])
  return (
    <Modal title={name} cancel={hide}>
      <input
        className="w-full"
        aria-label={quick ? 'Search files by path' : 'Search commands'}
        placeholder={quick ? 'Search files by path' : 'Search commands'}
        value={q}
        onChange={(e) => {
          set(e.target.value)
          select(0)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && items[index]) launch(items[index])
          if (e.key.startsWith('Arrow') && items.length) {
            e.preventDefault()
            select((index + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length)
          }
        }}
      />
      <div ref={list} className="results">
        {items.map((n, i) => (
          <button
            key={n}
            disabled={!quick && !enabled(n)}
            className={'row ' + (index === i ? 'active' : '')}
            onClick={() => launch(n)}
          >
            {quick ? <FileIcon path={n} /> : <CommandIcon name={n} />}
            <span className="truncate">{quick ? base(n) : n}</span>
            <small className="category truncate">{quick ? parent(n) : category(n)}</small>
            {!quick && <small className="ml-auto">{shortcuts[n]}</small>}
          </button>
        ))}
      </div>
      <div className="hints">↑ ↓ Navigate · Enter Select · Esc Close</div>
      {!items.length && (status === 'Searching…' ? status : 'No results')}
    </Modal>
  )
}
function Menu() {
  const data = layout((x) => x.menu)!,
    ref = useRef<HTMLDivElement>(null),
    auto = settings((x) => x.autoSave)
  useLayoutEffect(() => {
    const el = ref.current!,
      prev = document.activeElement
    el.style.left = Math.max(0, Math.min(data.x, innerWidth - el.offsetWidth)) + 'px'
    el.style.top = Math.max(0, Math.min(data.y, innerHeight - el.offsetHeight)) + 'px'
    el.querySelector<HTMLButtonElement>('button:enabled')?.focus()
    const outside = (e: PointerEvent) => {
      if (!el.contains(e.target as Node)) hide()
    }
    window.addEventListener('pointerdown', outside)
    return () => {
      window.removeEventListener('pointerdown', outside)
      if (prev instanceof HTMLElement) prev.focus()
    }
  }, [data])
  return (
    <div
      role="menu"
      ref={ref}
      className="dropdown"
      onKeyDown={(e) => {
        if (e.key === 'Tab') hide()
        if (e.key.startsWith('Arrow')) {
          e.preventDefault()
          const nodes = Array.from(ref.current!.querySelectorAll<HTMLButtonElement>('button:enabled'))
          nodes[
            (nodes.indexOf(document.activeElement as HTMLButtonElement) +
              (e.key === 'ArrowUp' ? -1 : 1) +
              nodes.length) %
              nodes.length
          ]?.focus()
        }
      }}
    >
      {data.items.map((n) => (
        <button
          role="menuitem"
          className={
            'row ' +
            (n === 'Delete' ? 'danger ' : '') +
            ([
              'Save',
              'Close Editor',
              'Delete',
              'Rename',
              'Find',
              'Toggle Sidebar',
              'Copy Relative Path',
              'Close Folder',
            ].includes(n)
              ? 'split'
              : '')
          }
          key={n}
          disabled={!groups[n] && !enabled(n)}
          onClick={() => (groups[n] ? menu(groups[n], data.x, data.y) : execute(n))}
        >
          {icons[n.replace(' Entry', '')] && <CommandIcon name={n} />}
          {n.replace(' Entry', '')}
          {groups[n] && <ChevronRight size={14} />}
          {auto && n === 'Auto Save' ? ' ✓' : ''}
          <small className="ml-auto">{shortcuts[n]}</small>
        </button>
      ))}
    </div>
  )
}
export function Overlays({ bright }: { bright: boolean }) {
  const { popup, menu } = layout(),
    d = dialog((s) => s.current),
    items = notices((s) => s.items)
  return (
    <>
      {menu && <Menu />}
      {popup === 'Export Workspace ZIP' ? (
        <Modal title={popup} cancel={hide}>
          <WorkspaceZip close={hide} />
        </Modal>
      ) : popup === 'Open Recent' ? (
        <Modal title={popup} cancel={hide}>
          <Recent />
        </Modal>
      ) : (
        popup && <Palette key={popup} name={popup} />
      )}
      {d && (
        <Modal title={d.title} cancel={() => d.resolve('Cancel')}>
          <p className="whitespace-pre-line break-all">{d.message}</p>
          {d.diff && (
            <DiffEditor
              height="55vh"
              width="74vw"
              original={d.diff[0]}
              modified={d.diff[1]}
              theme={bright ? 'codyarc-light' : 'codyarc-dark'}
              options={{ readOnly: true, automaticLayout: true }}
            />
          )}
          <div className="flex flex-wrap gap-2 mt-4 justify-end">
            {d.download && (
              <button className="secondary" onClick={d.download}>
                Download Recovery Copy
              </button>
            )}
            {d.actions.map((a, i) => (
              <button
                key={a}
                className={
                  [
                    'Delete',
                    'Delete All',
                    'Overwrite',
                    'Discard',
                    "Don't Save",
                    'Reset',
                    'Reload from Disk',
                    'Reload from Server',
                  ].includes(a)
                    ? 'destructive'
                    : i === 0
                      ? 'primary'
                      : 'secondary'
                }
                onClick={() => d.resolve(a)}
              >
                {a}
              </button>
            ))}
          </div>
        </Modal>
      )}
      <div className="toasts" aria-live="polite">
        {items.map((item, i) => (
          <div key={i} className={item.kind}>
            {item.kind === 'success' ? (
              <CircleCheck />
            ) : item.kind === 'error' ? (
              <CircleAlert />
            ) : item.kind === 'warning' ? (
              <TriangleAlert />
            ) : (
              <Info />
            )}
            <span>{item.message}</span>
            {item.kind === 'error' && (
              <button
                title="Error details"
                onClick={() => run(() => ask('Error details', item.message))}
              >
                Details
              </button>
            )}
            {item.retry && (
              <button
                onClick={() => {
                  dismiss(item)
                  item.retry?.()
                }}
              >
                Retry Save
              </button>
            )}
            <button className="ml-auto" title="Dismiss" onClick={() => dismiss(item)}>
              <X />
            </button>
          </div>
        ))}
      </div>
    </>
  )
}
