import { showAccount } from '../services/account'
import { useRef, useState, useEffect, type RefObject, type FormEvent } from 'react'
import { MailCheck, UserPlus } from 'lucide-react'
import './registration.css'

export function Registration({ recovery }: { recovery?: RefObject<HTMLDialogElement | null> }) {
  const heading = recovery ? 'reset-heading' : 'registration-heading'
  const ownDialog = useRef<HTMLDialogElement>(null)
  const dialog = recovery ?? ownDialog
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
      const result = await fetch(
        (recovery ? '/api/v1/auth/password-reset' : '/api/v1/auth/registration') +
          (confirm ? '/confirm' : ''),
        {
          method: 'POST',
          credentials: 'omit',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(values),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]),
        },
      )
      if (controller.signal.aborted) return
      if (result.status === 429) {
        setError('Too many requests. Try again in 15 minutes.')
        return
      }
      if (result.status === 400) {
        setError(
          confirm && recovery
            ? 'Check the code and password, or request another code.'
            : confirm
              ? 'Cannot create this account. Check your code and password, or use another address.'
              : 'Check the email address.',
        )
        return
      }
      if (
        result.status !== (confirm ? (recovery ? 200 : 201) : 202) ||
        (await result.json()).status !== (confirm ? (recovery ? 'reset' : 'registered') : 'requested')
      )
        throw Error('Service unavailable')
      if (!controller.signal.aborted) setStep(confirm ? 'done' : 'verify')
    } catch {
      if (!controller.signal.aborted)
        setError(
          recovery
            ? 'Could not confirm the reset. Check your connection and try again.'
            : 'Registration could not be confirmed. Check your connection and try again. Your local files are unaffected.',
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
      {!recovery && (
        <button
          title="Create account"
          aria-label="Create account"
          onClick={() => dialog.current?.showModal()}
        >
          <UserPlus size={17} />
          <span className="hidden xl:inline">Create account</span>
        </button>
      )}
      <dialog className="registration" aria-labelledby={heading} ref={dialog} onClose={reset}>
        <div className="modal">
          <h3 id={heading}>
            <MailCheck size={20} />
            {recovery
              ? step === 'done'
                ? 'Password reset'
                : step === 'verify'
                  ? 'Choose a new password'
                  : 'Reset your password'
              : step === 'done'
                ? 'Account created'
                : step === 'verify'
                  ? 'Verify your email'
                  : 'Create a CodyArc account'}
          </h3>
          {step === 'done' ? (
            <>
              <p>
                {recovery
                  ? 'All sessions have been signed out. Sign in again with your new password.'
                  : 'Your email is verified. You can continue working locally. This step does not sign you in.'}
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
              {!recovery && (
                <button className="secondary" onClick={() => dialog.current?.close()}>
                  Continue locally
                </button>
              )}
            </>
          ) : (
            <form onSubmit={submit} key={step}>
              {step === 'email' ? (
                <>
                  <p>
                    {recovery
                      ? 'Enter your account email to request a single-use password reset code.'
                      : 'You can edit locally without an account. Registration sends only your account details and keeps your project files on this device.'}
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
                    {recovery ? (
                      <>
                        If <strong>{email}</strong> has a CodyArc account, check its inbox for a code. It
                        expires in 15 minutes. Resetting your password signs you out everywhere.
                      </>
                    ) : (
                      <>
                        Check <strong>{email}</strong> for a 15-minute registration code. Existing
                        accounts cannot be replaced.
                      </>
                    )}
                  </p>
                  {import.meta.env.VITE_LOCAL_INBOX === '1' && (
                    <p>
                      Local development only. No email is sent externally.{' '}
                      <a
                        className="underline"
                        href={import.meta.env.DEV ? '/__codyarc/inbox' : 'http://127.0.0.1:18025/'}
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
                  {!recovery && (
                    <label>
                      Display name
                      <input name="displayName" autoComplete="nickname" required maxLength={80} />
                    </label>
                  )}
                  <label>
                    {recovery ? 'New password' : 'Password'}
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
                  {busy
                    ? 'Please wait…'
                    : step === 'email'
                      ? 'Send code'
                      : recovery
                        ? 'Reset password'
                        : 'Verify and create account'}
                </button>
              </div>
            </form>
          )}
        </div>
      </dialog>
    </>
  )
}
