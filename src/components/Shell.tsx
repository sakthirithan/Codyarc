import { Account } from '../features/Account'
import { Brand } from './Brand'
import { Tooltip } from './Tooltip'
import { Layers2, Search, Settings, PanelLeft, CircleCheck, Monitor, SunMoon, Menu } from 'lucide-react'
import { useState, useEffect } from 'react'
import { layout, settings, panel, tabs, workspace } from '../stores'
import { menus, menu, execute } from '../commands'
import { Tree } from '../features/Tree'
import { SearchPanel, Preferences } from '../features/Tools'
import { Editors } from '../features/Editors'
import { Welcome } from '../features/Welcome'
import { Overlays } from './Overlays'
import { position } from '../services/editor'
function Status() {
  const { active } = tabs(),
    s = settings(),
    w = workspace(),
    pos = position()
  return (
    <footer className="flex items-center gap-4 px-3">
      <Monitor size={14} />
      <span className="truncate">
        {w.fs
          ? (w.fs.owner ? 'Server workspace · ' : 'Local Workspace · ') + w.fs.root.name
          : 'Local Workspace'}
      </span>
      <span data-status={active?.status} role="status" className="truncate">
        {w.permission === 'denied' && (
          <button onClick={() => execute('Reconnect Folder')}>Reconnect Folder</button>
        )}
        {w.busy || (active ? active.status + (active.draft ? ' · Local draft' : '') : '')}
      </span>
      <div className="flex-1" />
      {active && (
        <>
          <span>
            Ln {pos.line}, Col {pos.column}
            {pos.length ? ' (' + pos.length + ' selected)' : ''}
          </span>
          <span className="max-md:hidden">
            {s.insertSpaces ? 'Spaces' : 'Tab Size'}: {s.tabSize}
          </span>
          <span className="max-md:hidden">UTF-8{active.bom ? ' BOM' : ''}</span>
          <span>{active.model.getEOL() === '\n' ? 'LF' : 'CRLF'}</span>
          <span>{active.model.getLanguageId()}</span>
        </>
      )}
      {active?.shared ? (
        <span>Live sync</span>
      ) : (
        <button title="Toggle Auto Save" aria-pressed={s.autoSave} onClick={() => execute('Auto Save')}>
          {s.autoSave && <CircleCheck size={14} />}Auto Save{!s.autoSave ? ' Off' : ''}
        </button>
      )}
    </footer>
  )
}
export function Shell() {
  const theme = settings((s) => s.theme),
    sidebarVisible = settings((s) => s.sidebarVisible),
    sidebarWidth = settings((s) => s.sidebarWidth),
    p = layout((x) => x.panel),
    open = tabs((x) => !!x.active)
  const [media] = useState(() => matchMedia('(prefers-color-scheme: light)')),
    [light, set] = useState(media.matches)
  useEffect(() => {
    media.onchange = () => set(media.matches)
    return () => {
      media.onchange = null
    }
  }, [media])
  const bright = theme === 'system' ? light : theme === 'light'
  return (
    <div
      data-theme={bright ? 'light' : 'dark'}
      className={'shell flex flex-col ' + (bright ? 'light' : '')}
    >
      <header>
        <div className="appName">
          <Brand /> CodyArc
        </div>
        <div className="menus">
          {Object.entries(menus).map(([name, items]) => (
            <button
              key={name}
              aria-haspopup="menu"
              onClick={(e) => menu(items, e.currentTarget.getBoundingClientRect().left, 46)}
            >
              {name}
            </button>
          ))}
        </div>
        <button
          className="compactMenu"
          aria-label="Application menu"
          title="Application menu"
          onClick={(e) => menu(Object.keys(menus), e.currentTarget.getBoundingClientRect().left, 46)}
        >
          <Menu />
        </button>
        <button className="command" title="Command Palette" onClick={() => execute('Command Palette')}>
          <Search size={15} />
          <span className="truncate">Search files or run a command</span>
          <kbd>Ctrl Shift P</kbd>
        </button>
        <div className="controls">
          {import.meta.env.VITE_EMAIL_REGISTRATION === '1' && <Account />}
          {[PanelLeft, SunMoon, Settings].map((Icon, i) => {
            const name = ['Toggle Sidebar', 'Change Color Theme', 'Settings'][i]
            return (
              <button key={name} title={name} aria-label={name} onClick={() => execute(name)}>
                <Icon size={17} />
              </button>
            )
          })}
        </div>
      </header>
      <div className="flex flex-1 min-h-0">
        <nav className="flex flex-col">
          {[Layers2, Search, Settings].map((Icon, i) => {
            const name = ['Explorer', 'Search', 'Settings'][i],
              on = sidebarVisible && p === name
            return (
              <button
                className={(on ? 'on ' : '') + (i === 2 ? 'mt-auto' : '')}
                key={name}
                title={name}
                aria-label={name}
                aria-pressed={on}
                onClick={() => (on ? execute('Toggle Sidebar') : panel(name))}
              >
                <Icon size={20} strokeWidth={1.5} />
              </button>
            )
          })}
        </nav>
        {sidebarVisible && (
          <aside style={{ width: sidebarWidth, '--width': sidebarWidth + 'px' } as React.CSSProperties}>
            <div
              role="separator"
              aria-label="Sidebar width"
              aria-valuemin={190}
              aria-valuemax={700}
              aria-valuenow={sidebarWidth}
              tabIndex={0}
              aria-orientation="vertical"
              className="resizeBar"
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId))
                  settings.setState({ sidebarWidth: Math.max(190, Math.min(700, e.clientX - 48)) })
              }}
              onKeyDown={(e) => {
                if (e.key.startsWith('Arrow'))
                  settings.setState({
                    sidebarWidth: Math.min(
                      700,
                      Math.max(190, sidebarWidth + (e.key === 'ArrowLeft' ? -10 : 10)),
                    ),
                  })
              }}
            />
            {p === 'Explorer' ? <Tree /> : p === 'Settings' ? <Preferences /> : <SearchPanel />}
          </aside>
        )}
        <main className="flex-1 min-w-0 flex flex-col relative">
          {open ? <Editors bright={bright} /> : <Welcome />}
        </main>
      </div>
      <Status />
      <Tooltip />
      <Overlays bright={bright} />
    </div>
  )
}
