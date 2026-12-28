import { account, showAccount } from '../services/account'
import { Cloud } from 'lucide-react'
import { Brand } from '../components/Brand'
import { CodeXml } from 'lucide-react'
import { FolderOpen, Search, Keyboard, History, X, Command, ShieldCheck } from 'lucide-react'
import { layout, workspace } from '../stores'
import { compatibility, execute, shortcuts } from '../commands'
import { supported } from '../services/filesystem'
import { choose, forget } from '../services/workspace'
export function Recent() {
  const recent = workspace((x) => x.recent)
  return recent.length ? (
    <div className="recent">
      {recent.map((r) => (
        <div key={r.id} className="flex">
          <button
            className="flex-1 min-w-0"
            title={r.handle.name}
            disabled={!supported}
            onClick={() => {
              layout.setState({ popup: undefined })
              choose(r)
            }}
          >
            <FolderOpen />
            <span className="truncate">{r.handle.name}</span>
            <small className="ml-auto">{new Date(r.date).toLocaleDateString()}</small>
          </button>
          <button title="Remove from recent" onClick={() => forget(r.id)}>
            <X />
          </button>
        </div>
      ))}
    </div>
  ) : (
    <div className="noRecent">
      <History size={27} strokeWidth={1.4} />
      <div>No recent workspaces yet.</div>
      <small>Folders you open will appear here.</small>
    </div>
  )
}
export function Welcome() {
  const root = workspace((x) => x.fs)
  const session = account((s) => s.session)
  return (
    <>
      <div className="tabbar startTab">
        <CodeXml size={16} />
        Get Started
      </div>
      <div className="welcome">
        <section className={root ? 'ready' : ''}>
          <div className="emblem">
            <Brand size={58} />
          </div>
          <h1>CodyArc</h1>
          <p className="tagline">Code. Connect. Create.</p>
          {!supported && <p role="alert">{compatibility}</p>}
          {root && <p className="prompt">Open a file to start editing.</p>}
          <div className="columns">
            <div className="actions">
              <button className="primary" disabled={!supported} onClick={() => execute('Open Folder')}>
                <FolderOpen size={17} />
                Open Folder
              </button>
              {import.meta.env.VITE_EMAIL_REGISTRATION === '1' && (
                <button className="link" onClick={showAccount}>
                  <Cloud size={16} />
                  {session ? 'My projects' : 'Sign in for projects'}
                </button>
              )}
              {[Command, Search, Keyboard].map((Icon, i) => {
                const item = ['Command Palette', 'Quick Open', 'Keyboard Shortcuts'][i]
                return (
                  <button
                    key={item}
                    className="link"
                    title={i === 1 && !root ? 'Open a folder to search files' : item}
                    disabled={i === 1 && !root}
                    onClick={() => execute(item)}
                  >
                    <Icon size={16} />
                    {item}
                    <kbd>{shortcuts[item]?.replaceAll('+', ' ')}</kbd>
                  </button>
                )
              })}
            </div>
            {!root && (
              <div className="history">
                <h2>Recent Workspaces</h2>
                <Recent />
              </div>
            )}
          </div>
          <p className="privacy">
            <ShieldCheck size={15} />
            {root?.owner
              ? 'Files save to your private project on this server.'
              : 'Local folders stay on your device.'}
          </p>
        </section>
      </div>
    </>
  )
}
