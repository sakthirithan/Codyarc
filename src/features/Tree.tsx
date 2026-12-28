import { memo, useEffect, useState, useRef } from 'react'
import {
  FilePlus,
  FolderPlus,
  RefreshCw,
  ListCollapse,
  Ellipsis,
  ChevronRight,
  ChevronDown,
  Folder,
  FolderOpen,
  ChevronsUpDown,
} from 'lucide-react'
import { ask, explorer, settings, tabs, workspace, reason } from '../stores'
import { base, join, type Entry } from '../services/filesystem'
import { openFile, run } from '../services/editor'
import { submit, target, transfer } from '../services/workspace'
import { creation, clipboard, execute, menu, enabled } from '../commands'
import { FileIcon } from '../components/FileIcon'
function Input() {
  const { selected, inline } = explorer()
  return (
    <input
      className="w-full"
      aria-label={inline?.mode}
      defaultValue={inline?.mode === 'Rename' ? base(selected.path) : ''}
      autoFocus
      onFocus={(e) => e.target.select()}
      onBlur={() => explorer.setState({ inline: undefined })}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') explorer.setState({ inline: undefined })
        if (e.key === 'Enter') {
          const name = e.currentTarget.value
          run(async () => {
            try {
              await submit(name)
            } catch (err) {
              if (err instanceof Error && err.message.includes('already exists'))
                await ask('Name already in use', err.message)
              else throw err
            }
          })
        }
      }}
    />
  )
}
let dragged: Entry | undefined
const Branch = memo(function Branch({ entry, depth }: { entry: Entry; depth: number }) {
  const { path, dir } = entry,
    selected = explorer((s) => s.selected.path === path),
    revision = explorer((s) => (dir ? s.revision : 0)),
    inline = explorer((s) =>
      s.inline?.path === path || s.selected.path === path ? s.inline : undefined,
    ),
    fs = workspace((x) => x.fs)!,
    hidden = settings((x) => x.showHiddenFiles),
    skip = settings((x) => x.explorerExclusions)
  const active = tabs((x) => x.active?.path === path),
    open = explorer((s) => dir && s.expanded.includes(path))
  const [list, set] = useState<Entry[]>(),
    [error, fail] = useState('')
  useEffect(() => {
    if (!open) return
    let alive = true
    fail('')
    fs.list(path)
      .then((v) => {
        if (alive) set(v)
      })
      .catch((e) => {
        if (alive) fail(reason(e))
      })
    return () => {
      alive = false
    }
  }, [fs, path, revision, open])
  const row = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (path && selected) row.current?.scrollIntoView({ block: 'nearest' })
  }, [path, selected])
  const select = () => explorer.setState({ selected: entry })
  function click() {
    select()
    const { expanded } = explorer.getState()
    if (dir)
      explorer.setState({ expanded: open ? expanded.filter((p) => p !== path) : [...expanded, path] })
    else run(() => openFile(path))
  }
  function context(x: number, y: number) {
    select()
    menu(
      !path
        ? [...creation, 'Collapse All', 'Paste Entry', 'Close Folder']
        : [...(dir ? creation : ['Open']), 'Copy Relative Path', ...clipboard, 'Rename', 'Delete'],
      x,
      y,
    )
  }
  const items = list?.filter(
    (e) =>
      (hidden || !base(e.path).startsWith('.')) &&
      !skip
        .split(',')
        .map((s) => s.trim())
        .includes(base(e.path)),
  )
  return (
    <>
      <div style={{ paddingLeft: depth * 15 + 5 }}>
        {inline?.mode === 'Rename' && selected ? (
          <Input />
        ) : (
          <button
            ref={row}
            role="treeitem"
            aria-level={depth + 1}
            aria-selected={selected}
            aria-expanded={dir ? open : undefined}
            title={path || fs.root.name}
            className={'row ' + (active ? 'active ' : '') + (!path ? 'rootrow' : '')}
            draggable={!!path}
            onDragStart={() => (dragged = entry)}
            onDragEnd={() => (dragged = undefined)}
            onDragOver={(e) => {
              if (dragged) e.preventDefault()
            }}
            onDrop={(e) => {
              e.preventDefault()
              const src = dragged
              if (src) run(() => transfer(src, join(target(entry), base(src.path)), true))
            }}
            onClick={click}
            onFocus={select}
            aria-current={active ? 'page' : undefined}
            onContextMenu={(e) => {
              e.preventDefault()
              e.currentTarget.focus()
              context(e.clientX, e.clientY)
            }}
            onKeyDown={(e) => {
              const nodes = Array.from(
                e.currentTarget
                  .closest('[role=tree]')!
                  .querySelectorAll<HTMLButtonElement>('[role=treeitem]'),
              )
              const i = nodes.indexOf(e.currentTarget)
              if (e.key.startsWith('Arrow')) e.preventDefault()
              if (e.key === 'ArrowDown' || (e.key === 'ArrowRight' && open)) nodes[i + 1]?.focus()
              if (e.key === 'ArrowUp') nodes[i - 1]?.focus()
              if ((e.key === 'ArrowRight' && dir && !open) || (e.key === 'ArrowLeft' && open)) click()
              else if (e.key === 'ArrowLeft')
                nodes
                  .slice(0, i)
                  .reverse()
                  .find((n) => Number(n.ariaLevel) === depth)
                  ?.focus()
            }}
          >
            {dir ? (
              <>
                {open ? <ChevronDown /> : <ChevronRight />}
                {path && (open ? <FolderOpen className="folderOpen" /> : <Folder />)}
              </>
            ) : (
              <FileIcon path={path} />
            )}
            <span className="truncate">{path ? base(path) : fs.root.name}</span>
          </button>
        )}
      </div>
      {open && (
        <>
          {inline?.path === path && inline.mode !== 'Rename' && (
            <div style={{ paddingLeft: depth * 14 + 20 }}>
              <Input />
            </div>
          )}
          {error ? (
            <p>{error}</p>
          ) : !items?.length ? (
            <small style={{ paddingLeft: depth * 14 + 24 }}>{items ? 'Empty' : 'Loading…'}</small>
          ) : (
            <div
              className={depth ? 'branch' : ''}
              style={{ '--indent': depth * 15 + 16 + 'px' } as React.CSSProperties}
            >
              {items.map((e) => (
                <Branch key={e.path} entry={e} depth={depth + 1} />
              ))}
            </div>
          )}
        </>
      )}
    </>
  )
})
export function Tree() {
  const fs = workspace((s) => s.fs)
  return (
    <>
      <h2>
        Workspace
        <button
          aria-label="More Actions"
          title="More Actions"
          onClick={(e) =>
            menu(
              [...creation, 'Collapse All', 'Open Folder', 'Open Recent', 'Close Folder'],
              e.currentTarget.getBoundingClientRect().left,
              86,
            )
          }
        >
          <Ellipsis />
        </button>
      </h2>
      <button
        className="selector"
        title={fs?.root.name || 'Open workspace menu'}
        aria-haspopup="menu"
        onClick={(e) => {
          const b = e.currentTarget.getBoundingClientRect()
          menu(
            ['Open Folder', 'Open Recent', 'Refresh', 'Reconnect Folder', 'Close Folder'],
            b.left,
            b.bottom + 3,
          )
        }}
      >
        <FolderOpen size={17} />
        <span className="truncate">{fs?.root.name ?? 'No workspace open'}</span>
        <ChevronsUpDown size={14} className="ml-auto" />
      </button>
      <h2 className="filesTitle">
        Files
        <span className="flex">
          {[FilePlus, FolderPlus, RefreshCw, ListCollapse].map((Icon, i) => {
            const n = [...creation, 'Collapse All'][i]
            return (
              <button key={n} title={n} aria-label={n} disabled={!enabled(n)} onClick={() => execute(n)}>
                <Icon size={15} />
              </button>
            )
          })}
        </span>
      </h2>
      {fs ? (
        <div role="tree" aria-label="Project">
          <Branch entry={{ path: '', dir: true }} depth={0} />
        </div>
      ) : (
        <div className="empty">
          <p>Open a local folder to browse and edit its files.</p>
          <button
            className="secondary"
            disabled={!enabled('Open Folder')}
            onClick={() => execute('Open Folder')}
          >
            <FolderOpen size={15} />
            Open Folder
          </button>
        </div>
      )}
    </>
  )
}
