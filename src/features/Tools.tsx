import { offlineState } from '../services/offline'
import { version } from '../../package.json'
import { Brand } from '../components/Brand'
import { FileIcon } from '../components/FileIcon'
import { Recent } from './Welcome'
import { CaseSensitive, WholeWord, X, Search, Square, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { choices, limits, settings, validate, workspace, type Key } from '../stores'
import { execute, enabled } from '../commands'
import { openFile, run } from '../services/editor'
import { scan, type Hit } from '../services/search'
export function useSearch(q: string, quick = false, sensitive = false, word = false, stop = false) {
  const [hits, set] = useState<Hit[]>([]),
    [status, label] = useState(''),
    fs = workspace((x) => x.fs)
  const exclusions = settings((x) => x.searchExclusions)
  useEffect(() => {
    if (stop) {
      label('Stopped')
      return
    }
    set([])
    label('')
    if (!fs || (!q && !quick)) return
    const controller = new AbortController()
    label('Searching…')
    const timer = setTimeout(() => {
      scan(controller.signal, q, quick, sensitive, word, (h) => set((old) => old.concat(h))).then(
        (n) => {
          if (!controller.signal.aborted) label(n ? n + ' skipped' : 'Done')
        },
        () => {
          if (!controller.signal.aborted) label('Search failed. Refresh the workspace.')
        },
      )
    }, 180)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [fs, q, quick, sensitive, word, stop, exclusions])
  return { hits, status }
}
export function SearchPanel() {
  const [q, set] = useState(''),
    [sensitive, toggle] = useState(false),
    [word, whole] = useState(false),
    [stop, cancel] = useState(false)
  const { hits, status } = useSearch(q, false, sensitive, word, stop),
    fs = workspace((x) => x.fs)
  const grouped = new Map<string, Hit[]>()
  for (const h of hits) {
    if (!grouped.has(h.path)) grouped.set(h.path, [])
    grouped.get(h.path)!.push(h)
  }
  return (
    <>
      <h2>Search</h2>
      <div className="searchPanel">
        {!fs ? (
          <div className="empty">
            <p>Open a folder to search its files.</p>
            <button
              disabled={!enabled('Open Folder')}
              className="secondary"
              onClick={() => execute('Open Folder')}
            >
              Open Folder
            </button>
          </div>
        ) : (
          <>
            <div className="inputRow">
              <Search size={15} />
              <input
                aria-label="Search workspace"
                placeholder="Search workspace"
                autoFocus
                value={q}
                onChange={(e) => {
                  set(e.target.value)
                  cancel(false)
                }}
              />
              <button
                title="Clear search"
                disabled={!q}
                onClick={() => {
                  set('')
                  cancel(false)
                }}
              >
                <X />
              </button>
            </div>
            <div className="filters">
              <button title="Match case" aria-pressed={sensitive} onClick={() => toggle(!sensitive)}>
                <CaseSensitive size={18} />
              </button>
              <button title="Whole word" aria-pressed={word} onClick={() => whole(!word)}>
                <WholeWord size={18} />
              </button>
              {(stop || status === 'Searching…') && (
                <button title={stop ? 'Resume' : 'Stop'} onClick={() => cancel(!stop)}>
                  {stop ? <Play /> : <Square />}
                </button>
              )}
              <small role="status">
                {!q
                  ? 'Enter a search term'
                  : status !== 'Done'
                    ? hits.length + ' · ' + status
                    : !hits.length
                      ? 'No results'
                      : hits.length +
                        (hits.length >= 1500 ? ' +' : '') +
                        ' lines in ' +
                        grouped.size +
                        ' files'}
              </small>
            </div>
            {[...grouped].map(([path, rows]) => (
              <details open key={path}>
                <summary title={path}>
                  <FileIcon path={path} />
                  <span className="truncate">{path}</span>
                  <small>{rows.length}</small>
                </summary>
                {rows.map(({ text = '', line, offset = 0 }) => (
                  <button key={line} className="row" onClick={() => run(() => openFile(path, line))}>
                    <small>{line}</small>
                    <span className="preview truncate">
                      {text.slice(0, offset)}
                      <mark>{text.slice(offset, offset + q.length)}</mark>
                      {text.slice(offset + q.length)}
                    </span>
                  </button>
                ))}
              </details>
            ))}
          </>
        )}
      </div>
    </>
  )
}
const sections: Record<string, Key[]> = {
  Appearance: ['theme', 'sidebarVisible', 'sidebarWidth'],
  Editor: [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'lineHeight',
    'tabSize',
    'insertSpaces',
    'wordWrap',
    'minimap',
    'lineNumbers',
    'cursorStyle',
    'renderWhitespace',
    'bracketColors',
  ],
  'Files & Saving': [
    'autoSave',
    'autoSaveMode',
    'autoSaveDelay',
    'confirmDelete',
    'showHiddenFiles',
    'maximumMiB',
  ],
  Workspace: ['explorerExclusions', 'searchExclusions'],
}
const captions: Record<string, string> = {
  dark: 'CodyArc Dark',
  light: 'CodyArc Light',
  system: 'Follow System',
  afterDelay: 'After delay',
  onFocusChange: 'On editor focus change',
  onWindowChange: 'On window focus change',
}
function caption(k: Key) {
  return (
    (
      {
        maximumMiB: 'File limit (MiB)',
        autoSaveDelay: 'Auto Save delay (ms)',
        confirmDelete: 'Extra folder confirmation',
      } as Partial<Record<Key, string>>
    )[k] ?? k.replace(/[A-Z]/g, (c) => ' ' + c).replace(/^./, (a) => a.toUpperCase())
  )
}
export function Preferences() {
  const offline = offlineState((s) => s.message)
  const s = settings(),
    [filter, setFilter] = useState('')
  const match = (text: string) => text.toLowerCase().includes(filter.trim().toLowerCase())
  return (
    <div className="prefs">
      <h2>Settings</h2>
      <input
        className="w-full"
        aria-label="Search settings"
        placeholder="Search settings…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      {Object.entries(sections).map(([section, keys]) => {
        const visible = keys.filter((k) => match(section + ' ' + caption(k)))
        if (!visible.length && !(section === 'Workspace' && match('Recent Workspaces'))) return null
        return (
          <section key={section}>
            <h3>{section}</h3>
            {section === 'Workspace' && visible.length > 0 && (
              <small>Separate excluded names with commas.</small>
            )}
            {visible.map((k) => {
              const v = s[k],
                range = limits[k],
                label = caption(k)
              function change(value: unknown) {
                settings.setState({ [k]: validate({ [k]: value })[k] })
              }
              return (
                <label key={k}>
                  {label}
                  {choices[k] ? (
                    <select
                      aria-label={label}
                      value={String(v)}
                      onChange={(e) => change(e.target.value)}
                    >
                      {choices[k]?.map((x) => (
                        <option key={x} value={x}>
                          {captions[x] ?? x}
                        </option>
                      ))}
                    </select>
                  ) : typeof v === 'boolean' ? (
                    <input type="checkbox" checked={v} onChange={(e) => change(e.target.checked)} />
                  ) : range ? (
                    <input
                      type="number"
                      key={String(v)}
                      min={range[0]}
                      max={range[1]}
                      defaultValue={String(v)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.currentTarget.blur()
                      }}
                      onBlur={(e) => {
                        change(e.target.valueAsNumber)
                        e.target.value = String(settings.getState()[k])
                      }}
                    />
                  ) : (
                    <input value={String(v)} onChange={(e) => change(e.target.value)} />
                  )}
                </label>
              )
            })}
            {section === 'Workspace' && match('Recent Workspaces') && (
              <>
                <h3>Recent Workspaces</h3>
                <Recent />
              </>
            )}
          </section>
        )
      })}
      {match('Keyboard Shortcuts') && (
        <button className="secondary" onClick={() => execute('Keyboard Shortcuts')}>
          Keyboard Shortcuts
        </button>
      )}
      {match('About CodyArc') && (
        <section>
          <h3>
            <Brand size={22} /> CodyArc P{version}
          </h3>
          <p>Local code editor for desktop Chrome and Edge. Project files stay on this device.</p>
          <p role="status">{offline}</p>
          <p>Project 1433 · Real-Time Collaborative Code Editor with Distributed Synchronization</p>
        </section>
      )}
      <button className="secondary" onClick={() => execute('Reset Settings')}>
        Reset to Defaults
      </button>
    </div>
  )
}
