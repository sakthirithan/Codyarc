import { ArrowLeft, BadgeCheck, HardDrive } from 'lucide-react'
import { useEffect, useState } from 'react'
import { account, api, type Session } from '../services/account'
import { reason } from '../stores'

type Details = { displayName: string; verified: boolean; projects: number; bytes: number }
const path = 'account/profile'

export function Profile({ session, back }: { session: Session; back: () => void }) {
  const [details, setDetails] = useState<Details>()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    api<Details>(path, undefined, 'GET', controller.signal)
      .then((value) => {
        if (controller.signal.aborted) return
        setDetails(value)
        setName(value.displayName)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(reason(e))
      })
    return () => controller.abort()
  }, [])
  async function save() {
    if (!details || busy) return
    setBusy(true)
    setError('')
    try {
      const { displayName } = await api<{ displayName: string }>(path, {
        displayName: name,
        previous: details.displayName,
      })
      if (account.getState().session !== session) return
      account.setState({ session: { ...session, user: { ...session.user, displayName } } })
      setName(displayName)
      setDetails({ ...details, displayName })
      setSaved(true)
    } catch (e) {
      setError(reason(e))
    } finally {
      setBusy(false)
    }
  }
  const initials = details?.displayName
    .split(/\s+/u)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase()
  return (
    <section className="accountProfile">
      <h4 className="flex items-center gap-3 font-semibold">
        <button aria-label="Back to projects" onClick={back}>
          <ArrowLeft size={16} />
        </button>
        Profile
      </h4>
      {!details && !error && <p role="status">Loading profile…</p>}
      {details && (
        <>
          <div className="flex items-center gap-3">
            <span aria-hidden className="profileInitials">
              {initials}
            </span>
            <div>
              <strong>{details.displayName}</strong>
              <div className="flex items-center gap-1 text-xs">
                {details.verified ? (
                  <>
                    <BadgeCheck size={14} />
                    Email verified
                  </>
                ) : (
                  'Email unverified'
                )}
              </div>
            </div>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <label>
              Display name
              <input
                autoComplete="nickname"
                required
                maxLength={80}
                value={name}
                disabled={busy}
                onChange={(e) => {
                  setName(e.target.value)
                  setSaved(false)
                  setError('')
                }}
              />
            </label>
            <div className="flex gap-3 items-center">
              <button
                className="primary"
                type="submit"
                disabled={busy || !name.trim() || name.trim() === details.displayName}
              >
                {busy ? 'Saving…' : 'Save name'}
              </button>
              {saved && <span role="status">Name saved</span>}
            </div>
          </form>
          <div>
            <strong className="flex items-center gap-2">
              <HardDrive size={15} />
              Project storage
            </strong>
            <p>
              {details.projects} of 25 projects owned · {details.bytes.toLocaleString()} bytes saved
            </p>
            <small>
              Each project can store 10 MiB of text. Local folders and projects owned by others are
              excluded.
            </small>
          </div>
        </>
      )}
      {error && <p role="alert">{error} Reopen Profile to refresh.</p>}
    </section>
  )
}
