import { Profile } from './Profile'
import { Sessions } from './Sessions'
import { incoming } from './Sharing'
import { Projects } from './Projects'
import { queue } from '../services/editor'
import { leave } from '../services/workspace'
import { workspace } from '../stores'
import { useEffect, useRef, useState } from 'react'
import { CircleUserRound, X } from 'lucide-react'
import { account, api, restoreSession, showAccount, type Session } from '../services/account'
import { reason } from '../stores'
import { Registration } from './Registration'
export function Account() {
  const { session, open } = account()
  const resetDialog = useRef<HTMLDialogElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [panel, setPanel] = useState<'projects' | 'devices' | 'profile'>('projects')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    void restoreSession().then(() => {
      if (incoming) showAccount()
    })
  }, [])
  useEffect(() => {
    if (open) dialog.current?.showModal()
    else dialog.current?.close()
  }, [open])
  function close() {
    setPanel('projects')
    account.setState({ open: false })
    setError('')
  }
  async function submit(values: object) {
    setError('')
    setBusy(true)
    try {
      if (workspace.getState().fs?.owner) {
        dialog.current?.close()
        if (!(await queue.run(leave))) return
      }
      if (session) {
        await api('auth/logout', values)
        account.setState({ session: undefined })
        close()
      } else {
        const result = await api<Session>('auth/login', values)
        account.setState({ session: result, open: true })
      }
    } catch (e) {
      account.setState({ open: true })
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      {!session && <Registration />}
      <button
        title={session ? 'Account' : 'Sign in'}
        aria-label={session ? 'Account' : 'Sign in'}
        onClick={showAccount}
      >
        <CircleUserRound size={17} />
        <span className="hidden lg:inline">{session ? 'Projects' : 'Sign in'}</span>
      </button>
      <dialog className="registration" aria-label="CodyArc account" ref={dialog} onClose={close}>
        <div className="modal">
          <h3>
            <CircleUserRound size={19} />
            {session ? session.user.displayName : 'Sign in to CodyArc'}
            <button className="ml-auto" aria-label="Close account" onClick={close}>
              <X size={16} />
            </button>
          </h3>
          {open &&
            (session ? (
              <>
                <p>{session.user.email}</p>
                {panel === 'profile' ? (
                  <Profile session={session} back={() => setPanel('projects')} />
                ) : panel === 'devices' ? (
                  <Sessions back={() => setPanel('projects')} />
                ) : (
                  <Projects owner={session.user.id} close={close} />
                )}
                <div className="flex gap-2 mt-4 flex-wrap">
                  {panel === 'projects' && (
                    <button disabled={busy} className="secondary" onClick={() => setPanel('profile')}>
                      Profile
                    </button>
                  )}
                  {panel === 'projects' && (
                    <button disabled={busy} className="secondary" onClick={() => setPanel('devices')}>
                      Active sessions
                    </button>
                  )}
                  <button disabled={busy} className="secondary" onClick={() => submit({})}>
                    Sign out
                  </button>
                  <button disabled={busy} className="secondary" onClick={() => submit({ all: true })}>
                    Sign out everywhere
                  </button>
                </div>
              </>
            ) : (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    void submit(Object.fromEntries(new FormData(e.currentTarget)))
                  }}
                >
                  <label>
                    Email address
                    <input name="email" type="email" required autoComplete="email" />
                  </label>
                  <label>
                    Password
                    <input name="password" type="password" required autoComplete="current-password" />
                  </label>
                  <button className="primary" type="submit" disabled={busy}>
                    {busy ? 'Signing in…' : 'Sign in'}
                  </button>
                </form>
                <button
                  type="button"
                  className="underline mt-3"
                  disabled={busy}
                  onClick={() => {
                    setError('')
                    resetDialog.current?.showModal()
                  }}
                >
                  Forgot password?
                </button>
              </>
            ))}
          {error && <p role="alert">{error}</p>}
        </div>
      </dialog>
      {open && !session && <Registration recovery={resetDialog} />}
    </>
  )
}
