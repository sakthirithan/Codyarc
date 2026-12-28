import { Zip, ZipPassThrough } from 'fflate'
import { valid } from './filesystem'

export const defaultExclusions =
  'node_modules, dist, build, coverage, .next, .venv, __pycache__, target, .cache'
const sensitive =
  /^(?:\.env(?:\..*)?|\.git|\.hg|\.svn|\.ssh|\.aws|\.gnupg|\.npmrc|\.netrc|\.pypirc|\.docker|\.kube|id_(?:rsa|dsa|ecdsa|ed25519)(?:\..*)?|.*\.(?:pem|key|p12|pfx|jks|keystore|env)|(?:credentials?|secrets?)(?:\..*)?|.*service[-_]?account.*\.json)$/i
const maxBytes = 64 * 1024 * 1024
const maxEntries = 3000

export function validateArchivePath(path: string) {
  const parts = path.split('/')
  if (parts.length > 32 || path.length > 1024)
    throw Error('The project contains a path that is too deep or long.')
  for (const part of parts) {
    if (
      part !== part.trim() ||
      /[\p{Cc}\p{Cf}]/u.test(part) ||
      part !== new TextDecoder().decode(new TextEncoder().encode(part))
    )
      throw Error('Unsafe archive name.')
    valid(part.normalize('NFKC'))
  }
}

type Item = { path: string; file?: File }
export type Plan = { items: Item[]; excluded: string[]; warnings: string[]; bytes: number }

export async function scanArchive(
  root: FileSystemDirectoryHandle,
  exclusions: string,
  signal: AbortSignal,
  progress: (message: string) => void,
): Promise<Plan> {
  const ignore = new Set(exclusions.split(',').map((x) => x.trim().toLowerCase()))
  const plan: Plan = { items: [], excluded: [], warnings: [], bytes: 0 }
  const seen = new Set<string>()
  let visited = 0
  async function visit(dir: FileSystemDirectoryHandle, prefix: string) {
    signal.throwIfAborted()
    for await (const [name, handle] of dir.entries()) {
      signal.throwIfAborted()
      if (++visited > 10000)
        throw Error('More than 10,000 entries scanned. Exclude larger folders and retry.')
      if (visited % 50 === 0) progress('Scanned ' + visited + ' entries…')
      if (name.includes('/')) throw Error('Unexpected path separator.')
      const path = prefix + name
      if (sensitive.test(name)) {
        plan.warnings.push(path)
        continue
      }
      if (ignore.has(name.toLowerCase())) {
        plan.excluded.push(path)
        continue
      }
      validateArchivePath(path)
      const normalized = path.normalize('NFKC').toUpperCase()
      if (seen.has(normalized)) throw Error('Ambiguous filenames. Rename one or exclude the duplicates.')
      seen.add(normalized)
      if (seen.size > maxEntries)
        throw Error('Export exceeds 3,000 entries. Exclude larger folders and retry.')
      if (handle.kind === 'directory') {
        plan.items.push({ path })
        await visit(handle, path + '/')
      } else {
        const file = await handle.getFile()
        plan.bytes += file.size
        if (plan.bytes > maxBytes) throw Error('Export exceeds 64 MiB. Exclude large files and retry.')
        plan.items.push({ path, file })
      }
    }
  }
  await visit(root, '')
  signal.throwIfAborted()
  return plan
}

export async function buildArchive(
  plan: Plan,
  signal: AbortSignal,
  progress: (message: string) => void,
) {
  signal.throwIfAborted()
  const chunks: BlobPart[] = []
  let done = false
  const zip = new Zip((error, data, final) => {
    if (error) throw error
    chunks.push(new Uint8Array(data))
    done = final
  })
  try {
    let count = 0
    for (const { path, file } of plan.items) {
      signal.throwIfAborted()
      validateArchivePath(path)
      const stream = new ZipPassThrough(file ? path : path + '/')
      if (!file) stream.attrs = 16
      zip.add(stream)
      if (file) {
        for (let offset = 0; offset < file.size; offset += 1024 * 1024) {
          const bytes = await file.slice(offset, offset + 1024 * 1024).arrayBuffer()
          signal.throwIfAborted()
          stream.push(new Uint8Array(bytes))
        }
      }
      stream.push(new Uint8Array(), true)
      if (++count % 25 === 0) progress('Packed ' + count + ' of ' + plan.items.length + ' entries…')
    }
    signal.throwIfAborted()
    zip.end()
    if (!done) throw Error('Archive could not be finalized.')
    return new Blob(chunks, { type: 'application/zip' })
  } finally {
    zip.terminate()
  }
}

export function planSnapshot(
  entries: { path: string; dir: boolean; text: string }[],
  exclusions: string,
): Plan {
  const plan: Plan = { items: [], warnings: [], excluded: [], bytes: 0 }
  const seen = new Set<string>()
  const ignore = new Set(exclusions.split(',').map((s) => s.trim().toLowerCase()))
  for (const { path, dir, text } of entries) {
    validateArchivePath(path)
    const names = path.split('/')
    if (names.some((name) => sensitive.test(name))) {
      plan.warnings.push(path)
      continue
    }
    if (names.some((name) => ignore.has(name.toLowerCase()))) {
      plan.excluded.push(path)
      continue
    }
    const key = path.normalize('NFKC').toUpperCase()
    if (seen.has(key)) throw Error('Ambiguous filenames. Rename one or exclude the duplicates.')
    seen.add(key)
    const file = dir ? undefined : new File([text], names.at(-1)!)
    plan.bytes += file?.size ?? 0
    if (seen.size > maxEntries || plan.bytes > maxBytes) throw Error('Project exceeds ZIP limits.')
    plan.items.push({ path, file })
  }
  return plan
}
