import { run, docs } from '../services/editor'
import { inspect } from '../services/workspace'
import { useEffect, useState } from 'react'
import { api } from '../services/account'
import type { Project } from '../services/project'
import { reason } from '../stores'

type Team = {
  role: string
  members: { user: { id: string; displayName: string }; role: string }[]
  pending: { id: string; email?: string; role: string }[]
}
type Pending = { id: string; role: string; workspace: { name: string; owner: { displayName: string } } }
const fragment = location.hash.slice(1)
export const incoming = /^join=[\w-]{43}$/.test(fragment) ? fragment.slice(5) : ''
if (incoming) history.replaceState(null, '', location.pathname + location.search)

export function Join({ refresh }: { refresh: () => void }) {
  const [code, setCode] = useState(incoming)
  const [pending, setPending] = useState<Pending[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    api<Pending[]>('sharing')
      .then(setPending)
      .catch((e) => setError(reason(e)))
  }, [])
  async function respond(accept: boolean, id?: string) {
    try {
      await api(
        'sharing/respond',
        id ? { id, accept } : { code: code.trim().split('#join=').pop(), accept },
      )
      setError('')
      setCode('')
      setPending((list) => list.filter((x) => x.id !== id))
      refresh()
    } catch {
      setError('Check your account and invitation. It may be expired, used or revoked.')
    }
  }
  return (
    <>
      <details open={!!incoming || !!pending.length}>
        <summary className="cursor-pointer">
          Join a project {pending.length ? '(' + pending.length + ')' : ''}
        </summary>
        <form
          className="mt-2"
          onSubmit={(e) => {
            e.preventDefault()
            void respond(true)
          }}
        >
          <input
            aria-label="Invitation code"
            value={code}
            placeholder="Paste link or invitation code"
            onChange={(e) => setCode(e.target.value)}
          />
          <button className="secondary" disabled={!code.trim()}>
            Join
          </button>
        </form>
        {pending.map((p) => (
          <div key={p.id} className="flex gap-2 items-center mt-2">
            <span className="flex-1">
              {p.workspace.name} · {p.role} · {p.workspace.owner.displayName}
            </span>
            <button className="secondary" onClick={() => respond(true, p.id)}>
              Accept
            </button>
            <button onClick={() => respond(false, p.id)}>Decline</button>
          </div>
        ))}
        {error && <p role="alert">{error}</p>}
      </details>
    </>
  )
}

export function Sharing({
  project,
  done,
  active,
}: {
  project: Project
  done: () => void
  active: boolean
}) {
  const [team, setTeam] = useState<Team>()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const path = 'sharing/' + project.id
  useEffect(() => {
    api<Team>(path, { op: 'list' })
      .then(setTeam)
      .catch((e) => setError(reason(e)))
  }, [path])
  async function change(op: string, fields: object = {}) {
    setBusy(true)
    setError('')
    setCode('')
    try {
      if (op === 'invite' && active && !project.live && docs().some((d) => d.modified))
        throw Error('Save pending edits before enabling live editing.')
      const data = await api<{ code?: string }>(path, { op, ...fields })
      if (op === 'leave' || op === 'handover') {
        done()
        return
      }
      if (data.code) {
        setCode(data.code)
        if (active) run(inspect)
      }
      setTeam(await api<Team>(path, { op: 'list' }))
    } catch (e) {
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  const owner = team?.role === 'owner'
  return (
    <section className="projectPicker">
      <h4>
        Sharing · {project.name}
        <button onClick={done}>Back to projects</button>
      </h4>
      {error && <p role="alert">{error}</p>}
      {owner && (
        <>
          <p>
            Inviting turns on live editing. Invite by account email or leave it blank for a single-use
            link. Invitations expire in 48 hours. Email invitations appear in the recipient’s Projects
            menu.
          </p>
          <form
            className="flex-wrap"
            onSubmit={(e) => {
              e.preventDefault()
              const data = new FormData(e.currentTarget)
              void change('invite', { email: data.get('email') || undefined, role: data.get('role') })
            }}
          >
            <input
              aria-label="Invite email"
              type="email"
              name="email"
              placeholder="Account email (optional)"
            />
            <select name="role" aria-label="Invitation role">
              <option value="viewer">Viewer</option>
              <option value="editor">Editor</option>
            </select>
            <button className="primary" disabled={busy}>
              Invite
            </button>
          </form>
          {code && (
            <label>
              Copy the invitation link
              <input
                readOnly
                onFocus={(e) => e.target.select()}
                value={location.origin + '/#join=' + code}
              />
              <small>Code · {code}</small>
            </label>
          )}
          {team?.pending.map((inv) => (
            <div className="flex gap-2 items-center" key={inv.id}>
              <span className="flex-1">
                {inv.email || 'Single-use link'} · {inv.role}
              </span>
              <button disabled={busy} onClick={() => change('revoke', { id: inv.id })}>
                Revoke
              </button>
            </div>
          ))}
        </>
      )}
      <strong>Members</strong>
      {team?.members.map(({ user, role }) => (
        <div key={user.id} className="flex flex-wrap gap-2 items-center">
          <span className="flex-1">{user.displayName}</span>
          {!owner || role === 'owner' ? (
            <span>{role}</span>
          ) : (
            <>
              <select
                aria-label={'Role for ' + user.displayName}
                disabled={busy}
                value={role}
                onChange={(e) => change('role', { id: user.id, role: e.target.value })}
              >
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
              </select>
              <button
                disabled={busy}
                onClick={() => {
                  if (confirm('Remove ' + user.displayName + ' from this project?'))
                    void change('remove', { id: user.id })
                }}
              >
                Remove
              </button>
              {!active && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        'Transfer ownership to ' +
                          user.displayName +
                          '? You will become an editor and all outstanding invitations will expire.',
                      )
                    )
                      void change('handover', { id: user.id, name: project.name })
                  }}
                >
                  Transfer
                </button>
              )}
            </>
          )}
        </div>
      ))}
      {!owner && team && !active && (
        <button
          className="secondary"
          onClick={() => {
            if (confirm('Leave this project?')) void change('leave')
          }}
        >
          Leave project
        </button>
      )}
    </section>
  )
}
