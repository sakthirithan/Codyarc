import { Join, Sharing } from './Sharing'
import { Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Folder, Plus, Trash2, Pencil, RefreshCw } from 'lucide-react'
import { api } from '../services/account'
import { openProject, type Project } from '../services/project'
import { reason, workspace } from '../stores'
export function Projects({ owner, close }: { owner: string; close: () => void }) {
  const [share, setShare] = useState<Project>()
  const [items, setItems] = useState<Project[]>([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [filter, setFilter] = useState('')
  const [sorted, setSorted] = useState(false)
  const [edit, setEdit] = useState<Project>()
  const [remove, setRemove] = useState<Project>()
  const current = workspace((s) => s.id)
  async function refresh() {
    setBusy(true)
    setError('')
    try {
      setItems(await api<Project[]>('workspaces'))
    } catch (e) {
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void refresh()
  }, [])
  function select(p: Project) {
    close()
    openProject(p, owner)
  }
  async function change() {
    setError('')
    setBusy(true)
    try {
      if (remove) {
        await api('workspaces/' + remove.id, { op: 'delete', name: remove.name })
        setRemove(undefined)
      } else if (edit) {
        await api('workspaces/' + edit.id, { op: 'rename', name })
        setName('')
        setEdit(undefined)
      } else {
        const created = await api<Project>('workspaces', { name })
        select(created)
        return
      }
      await refresh()
    } catch (e) {
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  if (share)
    return (
      <Sharing
        project={share}
        active={current === 'server:' + owner + ':' + share.id}
        done={() => {
          setShare(undefined)
          void refresh()
        }}
      />
    )
  const results = items.filter((p) => p.name.toLowerCase().includes(filter.toLowerCase()))
  if (sorted) results.sort((a, b) => a.name.localeCompare(b.name))
  return (
    <section className="projectPicker">
      <h4>
        Projects
        <button onClick={refresh} disabled={busy} aria-label="Refresh projects">
          <RefreshCw size={14} />
        </button>
      </h4>
      <Join refresh={refresh} />
      {remove ? (
        <div className="grid gap-2">
          <p>
            Permanently delete <strong>{remove.name}</strong> and every file in it?
          </p>
          <div className="flex gap-2">
            <button disabled={busy} className="secondary" onClick={() => setRemove(undefined)}>
              Cancel
            </button>
            <button disabled={busy} className="destructive" onClick={change}>
              Delete project
            </button>
          </div>
        </div>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void change()
            }}
          >
            <input
              disabled={busy}
              aria-label="Project name"
              placeholder={edit ? 'New project name' : 'Project name'}
              required
              value={name}
              maxLength={80}
              onChange={(e) => setName(e.target.value)}
            />
            <button disabled={busy || !name.trim()} className="primary" type="submit">
              {!edit && <Plus size={15} />}
              {edit ? 'Rename' : 'Create'}
            </button>
            {edit && (
              <button
                type="button"
                onClick={() => {
                  setEdit(undefined)
                  setName('')
                }}
              >
                Cancel
              </button>
            )}
          </form>
          {items.length > 0 && (
            <div className="flex gap-2">
              <input
                placeholder="Search projects"
                aria-label="Search projects"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <button className="secondary" onClick={() => setSorted(!sorted)}>
                {sorted ? 'A–Z' : 'Recent'}
              </button>
            </div>
          )}
          <div className="projectList">
            {results.map((p) => {
              const active = current === 'server:' + owner + ':' + p.id
              return (
                <div key={p.id}>
                  <button
                    className="min-w-0 flex-1"
                    disabled={busy}
                    aria-label={'Open ' + p.name}
                    onClick={() => select(p)}
                  >
                    <Folder size={17} />
                    <span className="truncate">
                      {p.name}
                      {p.live ? ' · Live' : ''}
                    </span>
                    <small className="ml-auto">
                      {active
                        ? 'Open'
                        : p._count?.entries === 1
                          ? '1 item'
                          : p._count?.entries + ' items'}
                    </small>
                  </button>
                  <button
                    aria-label={'Share ' + p.name}
                    title="Members and invitations"
                    onClick={() => setShare(p)}
                  >
                    <Users size={16} />
                  </button>
                  {p.role !== 'owner' ? (
                    <small>{p.role}</small>
                  ) : active ? (
                    <small>Close to manage</small>
                  ) : (
                    <>
                      <button
                        disabled={busy}
                        aria-label={'Rename ' + p.name}
                        onClick={() => {
                          setEdit(p)
                          setName(p.name)
                        }}
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        disabled={busy}
                        aria-label={'Delete ' + p.name}
                        onClick={() => setRemove(p)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              )
            })}
            {!results.length && (
              <p>
                {busy
                  ? 'Loading projects…'
                  : filter
                    ? 'No matches.'
                    : 'Create your first project to save files on this server.'}
              </p>
            )}
          </div>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
