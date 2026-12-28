import { ArrowLeft, Monitor, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../services/account'
import { reason } from '../stores'

type BrowserSession = {
  id: string
  device: string
  current: boolean
  expiresAt: string
}

export function Sessions({ back }: { back: () => void }) {
  const [items, setItems] = useState<BrowserSession[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)
  const [target, setTarget] = useState('')
  async function refresh(signal?: AbortSignal) {
    setBusy(true)
    setError('')
    setTarget('')
    try {
      const result = await api<BrowserSession[]>('auth/sessions', undefined, 'GET', signal)
      if (!signal?.aborted) setItems(result)
    } catch (e) {
      if (!signal?.aborted) setError(reason(e))
    } finally {
      if (!signal?.aborted) setBusy(false)
    }
  }
  useEffect(() => {
    const controller = new AbortController()
    void refresh(controller.signal)
    return () => controller.abort()
  }, [])
  async function revoke() {
    setBusy(true)
    setError('')
    try {
      await api('auth/sessions/revoke', { id: target })
      await refresh()
    } catch (e) {
      setError(reason(e))
      setBusy(false)
    }
  }
  return (
    <section className="projectPicker">
      <h4>
        <button onClick={back} aria-label="Back to projects">
          <ArrowLeft size={16} />
        </button>
        Active sessions
        <button aria-label="Refresh sessions" disabled={busy} onClick={() => void refresh()}>
          <RefreshCw size={15} />
        </button>
      </h4>
      <p>Check which browsers can access your projects. Browser names are estimates.</p>
      {busy && <p role="status">Updating sessions…</p>}
      {error && <p role="alert">{error}</p>}
      <div className="projectList">
        {items.map((item) => (
          <div key={item.id}>
            <Monitor size={16} />
            <div className="grow">
              <span>{item.device}</span>
              <br />
              <small>Expires {new Date(item.expiresAt).toLocaleString()}</small>
            </div>
            {item.current ? (
              <span className="text-xs">This session</span>
            ) : target === item.id ? (
              <>
                <button disabled={busy} onClick={() => setTarget('')}>
                  Cancel
                </button>
                <button className="destructive" disabled={busy} onClick={revoke}>
                  Confirm sign out
                </button>
              </>
            ) : (
              <button disabled={busy} className="secondary" onClick={() => setTarget(item.id)}>
                Revoke
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
