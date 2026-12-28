import { showAccount } from '../services/account'
import { useRef, useState, useEffect, type FormEvent } from 'react'
import { MailCheck, UserPlus } from 'lucide-react'
import './registration.css'

export function Registration() {
  const dialog = useRef<HTMLDialogElement>(null)
  const pending = useRef<AbortController | null>(null)
  const [email, setEmail] = useState(''),
    [step, setStep] = useState<'email' | 'verify' | 'done'>('email')
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  useEffect(() => () => pending.current?.abort(), [])
  function reset() {
    pending.current?.abort()
    pending.current = null
    setStep('email')
    setEmail('')
    setError('')
    setBusy(false)
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    const confirm = step === 'verify'
    const values = confirm ? { ...Object.fromEntries(new FormData(e.currentTarget)), email } : { email }
    setError('')
    setBusy(true)
    try {
      const result = await fetch('/api/v1/auth/registration' + (confirm ? '/confirm' : ''), {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]),
      })
      if (controller.signal.aborted) return
      if (result.status === 429) {
        setError('Too many requests. Try again in 15 minutes.')
        return
      }
      if (result.status === 400) {
        setError(
          confirm
            ? 'Cannot create this account. Check your code and password, or use another address.'
            : 'Check the email address.',
        )
        return
      }
      if (
        result.status !== (confirm ? 201 : 202) ||
        (await result.json()).status !== (confirm ? 'registered' : 'requested')
      )
        throw Error('Service unavailable')
      if (!controller.signal.aborted) setStep(confirm ? 'done' : 'verify')
    } catch {
      if (!controller.signal.aborted)
        setError(
          'Registration could not be confirmed. Check your connection and try again. Your local files are unaffected.',
        )
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setBusy(false)
      }
    }
  }
  return (
    <>
      <button
        title="Create account"
        aria-label="Create account"
        onClick={() => dialog.current?.showModal()}
      >
        <UserPlus size={17} />
        <span className="hidden xl:inline">Create account</span>
      </button>
      <dialog
        className="registration"
        aria-labelledby="registration-heading"
        ref={dialog}
        onClose={reset}
      >
        <div className="modal">
          <h3 id="registration-heading">
            <MailCheck size={20} />
            {step === 'done'
              ? 'Account created'
              : step === 'verify'
                ? 'Verify your email'
                : 'Create a CodyArc account'}
          </h3>
          {step === 'done' ? (
            <>
              <p>
                Your email is verified. You can continue working locally. This step does not sign you in.
              </p>
              <button
                className="primary"
                onClick={() => {
                  dialog.current?.close()
                  showAccount()
                }}
              >
                Sign in now
              </button>
              <button className="secondary" onClick={() => dialog.current?.close()}>
                Continue locally
              </button>
            </>
          ) : (
            <form onSubmit={submit} key={step}>
              {step === 'email' ? (
                <>
                  <p>
                    You can edit locally without an account. Registration sends only your account details
                    and keeps your project files on this device.
                  </p>
                  <label>
                    Email address
                    <input
                      required
                      type="email"
                      maxLength={254}
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                </>
              ) : (
                <>
                  <p>
                    Check <strong>{email}</strong> for a 15-minute registration code. Existing accounts
                    cannot be replaced.
                  </p>
                  {import.meta.env.VITE_LOCAL_INBOX === '1' && (
                    <p>
                      Local development only. No email is sent externally.{' '}
                      <a
                        className="underline"
                        href="http://127.0.0.1:18025/"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open test inbox
                      </a>
                    </p>
                  )}
                  <label>
                    Verification code
                    <input
                      name="code"
                      autoComplete="one-time-code"
                      required
                      pattern="[A-Za-z0-9_\-]{43}"
                      maxLength={43}
                      spellCheck={false}
                    />
                  </label>
                  <label>
                    Display name
                    <input name="displayName" autoComplete="nickname" required maxLength={80} />
                  </label>
                  <label>
                    Password
                    <input
                      name="password"
                      autoComplete="new-password"
                      type="password"
                      required
                      minLength={15}
                      maxLength={128}
                    />
                  </label>
                  <small>Use 15–128 characters and at least five distinct characters.</small>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setStep('email')
                      setError('')
                    }}
                  >
                    Change email or request another code
                  </button>
                </>
              )}
              {error && <p role="alert">{error}</p>}
              <div className="flex gap-2 justify-end">
                <button type="button" className="secondary" onClick={() => dialog.current?.close()}>
                  Cancel
                </button>
                <button className="primary" type="submit" disabled={busy}>
                  {busy ? 'Please wait…' : step === 'email' ? 'Send code' : 'Verify and create account'}
                </button>
              </div>
            </form>
          )}
        </div>
      </dialog>
    </>
  )
}
