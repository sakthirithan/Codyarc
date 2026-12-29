import process from 'node:process'
import { spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { loadEnv } from 'vite'
const { fetch, AbortSignal, console } = globalThis

async function available() {
  let res
  try {
    res = await fetch('http://127.0.0.1:4100/api/v1/health/ready', {
      signal: AbortSignal.timeout(2500),
      redirect: 'error',
    })
  } catch (e) {
    if (e.cause?.code === 'ECONNREFUSED') return false
    throw e
  }
  if (!res.ok || (await res.json()).status !== 'ready')
    throw Error('Port 4100 is occupied or the CodyArc API is not ready.')
  return true
}

async function ensureLocal() {
  if (await available()) return
  console.log('Starting the local CodyArc API, database and test inbox…')
  const args = ['-NoProfile', '-NonInteractive', '-File', 'scripts/start-local.ps1', '-Background']
  const options = { stdio: 'inherit', windowsHide: true }
  let result = spawnSync('pwsh.exe', args, options)
  if (result.error?.code === 'ENOENT') result = spawnSync('powershell.exe', args, options)
  if (result.error) throw result.error
  if (result.status !== 0)
    throw Error('Could not start CodyArc. Run npm run dev:guest for local folders only.')
  for (let i = 0; i < 40; i++) {
    if (await available()) return
    await delay(250)
  }
  throw Error('Check the website logs in LocalAppData/CodyArc/development.')
}

if (
  process.platform === 'win32' &&
  loadEnv('development', process.cwd()).VITE_EMAIL_REGISTRATION === undefined
) {
  await ensureLocal()
  console.log('CodyArc API ready on 127.0.0.1:4100 · Development inbox http://127.0.0.1:18025/')
}
