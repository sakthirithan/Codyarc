import { useEffect, useRef, useState } from 'react'
import { Download, ShieldAlert } from 'lucide-react'
import {
  buildArchive,
  defaultExclusions,
  scanArchive,
  planSnapshot,
  type Plan,
} from '../services/archive'
import { reason, workspace } from '../stores'

export function WorkspaceZip({ close }: { close: () => void }) {
  const fs = workspace((s) => s.fs)
  const root = fs?.root
  const [exclude, setExclude] = useState(defaultExclusions)
  const [plan, setPlan] = useState<Plan>()
  const [url, setUrl] = useState('')
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const task = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      task.current?.abort()
    },
    [root],
  )
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url)
    },
    [url],
  )

  async function prepare(reviewed?: Plan) {
    if (!fs || task.current) return
    const controller = new AbortController()
    task.current = controller
    setError('')
    setProgress(reviewed ? 'Preparing ZIP…' : 'Scanning saved files…')
    try {
      if (reviewed) {
        const blob = await buildArchive(reviewed, controller.signal, setProgress)
        controller.signal.throwIfAborted()
        setUrl(URL.createObjectURL(blob))
      } else {
        const result = fs.snapshot
          ? planSnapshot((await fs.snapshot(controller.signal)).entries, exclude)
          : await scanArchive(fs.local!, exclude, controller.signal, setProgress)
        controller.signal.throwIfAborted()
        setPlan(result)
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(reason(e))
        setPlan(undefined)
      }
    } finally {
      task.current = null
      if (!controller.signal.aborted) setProgress('')
    }
  }
  if (!root) return <p>Open a project to export saved files.</p>
  return (
    <div className="grid gap-3 w-[min(520px,78vw)]">
      <p className="break-all">
        Export saved files in <strong>{root.name}</strong>. Save any pending edits first. The archive
        stays on this device.
      </p>
      <label className="grid gap-1">
        Exclude file and folder names, separated by commas
        <input
          value={exclude}
          disabled={!!progress}
          onChange={(e) => {
            setExclude(e.target.value)
            setPlan(undefined)
            setUrl('')
            setError('')
          }}
        />
      </label>
      <p>
        Common credential files and Git history are skipped automatically. Other files may contain
        secrets. Review the list before sharing.
      </p>
      {error && <div role="alert">{error}</div>}
      {plan && (
        <>
          <div className="flex gap-3 items-center">
            <strong>
              {plan.items.length} entries · {plan.bytes.toLocaleString()} bytes
            </strong>
            <span>{plan.excluded.length + plan.warnings.length} excluded</span>
          </div>
          <div
            className="max-h-[30dvh] overflow-auto p-2 rounded border border-[var(--color-border-strong)] break-all text-sm"
            tabIndex={0}
            aria-label="Archive contents"
          >
            {plan.warnings.length > 0 && (
              <div className="flex gap-2 items-center">
                <ShieldAlert size={15} />
                Protected names skipped
              </div>
            )}
            {plan.warnings.map((path) => (
              <p key={path}>Skipped · {path}</p>
            ))}
            {plan.excluded.map((path) => (
              <p key={path}>Excluded · {path}</p>
            ))}
            <strong>{plan.items.length ? 'Included' : 'No files or folders to export'}</strong>
            {plan.items.map(({ path, file }) => (
              <div key={path} className="font-mono">
                {path}
                {!file && '/'}
              </div>
            ))}
          </div>
        </>
      )}
      <div role="status">{progress || (url ? 'Your ZIP is ready to download.' : '')}</div>
      <div className="flex justify-end gap-2 flex-wrap">
        <button className="secondary" onClick={close}>
          {url ? 'Close' : 'Cancel'}
        </button>
        {!progress && (
          <button
            className={plan ? 'secondary' : 'primary'}
            onClick={() => {
              setUrl('')
              setPlan(undefined)
              void prepare()
            }}
          >
            {plan ? 'Scan Again' : 'Review Files'}
          </button>
        )}
        {!progress && plan && !url && (
          <button className="primary" disabled={!plan.items.length} onClick={() => void prepare(plan)}>
            Create ZIP
          </button>
        )}
        {url && (
          <a
            href={url}
            className="flex gap-2 items-center underline px-2"
            download="CodyArc-workspace.zip"
          >
            <Download size={15} />
            Download ZIP
          </a>
        )}
      </div>
    </div>
  )
}
