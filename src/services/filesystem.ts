export type Entry = { id?: string; tree?: number; path: string; dir: boolean }
export type Disk = {
  collaboration?: { project: string; user: string }
  version?: { id: string; revision: number }
  value: string
  bom: boolean
  time: number
}
export interface Provider {
  root: { name: string }
  local?: FileSystemDirectoryHandle
  owner?: string
  readonly?: boolean
  sharedMember?: boolean
  snapshot?(signal: AbortSignal): Promise<{ entries: (Entry & { text: string })[] }>
  permission(request: boolean): Promise<PermissionState>
  list(path: string): Promise<Entry[]>
  create(e: Entry): Promise<void>
  read(path: string, limit: number): Promise<Disk>
  write(path: string, value: string, expected?: Disk): Promise<void | Disk['version']>
  remove(path: string, expected?: Entry): Promise<void>
  transfer(e: Entry, to: string, move: boolean, progress: (msg: string) => void): Promise<void>
}
export const base = (p: string) => p.split('/').pop()!
export const parent = (p: string) => p.split('/').slice(0, -1).join('/')
export const within = (p: string, folder: string) => p === folder || p.startsWith(folder + '/')
export function valid(name: string) {
  if (
    !name.trim() ||
    /[<>:"/\\|?*]|[. ]$/.test(name) ||
    [...name].some((c) => c.charCodeAt(0) < 32) ||
    /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name)
  )
    throw Error('Enter a valid, non-reserved filename.')
  return name
}
export const join = (dir: string, name: string) => (dir ? dir + '/' : '') + valid(name)
export function parts(path: string) {
  return path ? path.split('/').map(valid) : []
}
export function sort(a: Entry, b: Entry) {
  return Number(b.dir) - Number(a.dir) || a.path.localeCompare(b.path)
}
export const supported =
  window.isSecureContext &&
  typeof window.showDirectoryPicker === 'function' &&
  typeof window.FileSystemFileHandle?.prototype.createWritable === 'function'
const mode = { mode: 'readwrite' } as const
export const pick = () => window.showDirectoryPicker(mode)
export class Local implements Provider {
  constructor(readonly root: FileSystemDirectoryHandle) {}
  get local() {
    return this.root
  }
  async permission(request: boolean) {
    const p = await this.root.queryPermission(mode)
    return p === 'prompt' && request ? this.root.requestPermission(mode) : p
  }
  private async dir(path: string) {
    let h = this.root
    for (const n of parts(path)) h = await h.getDirectoryHandle(n)
    return h
  }
  private async file(p: string) {
    parts(p)
    return (await this.dir(parent(p))).getFileHandle(valid(base(p)))
  }
  async list(path: string) {
    const entries: Entry[] = []
    for await (const [name, h] of (await this.dir(path)).entries()) {
      entries.push({ path: path ? path + '/' + name : name, dir: h.kind === 'directory' })
    }
    return entries.sort(sort)
  }
  private async vacant(p: string) {
    parts(p)
    const dir = await this.dir(parent(p)),
      name = valid(base(p))
    for await (const key of dir.keys())
      if (key.toLowerCase() === name.toLowerCase())
        throw Error('Destination already exists. Choose another name.')
    // Also check aliases on case-insensitive or normalizing filesystems.
    try {
      await dir.getFileHandle(name)
      throw Error('Destination already exists.')
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'NotFoundError')) throw e
    }
    return dir
  }
  async create(e: Entry) {
    const d = await this.vacant(e.path),
      n = base(e.path)
    if (e.dir) await d.getDirectoryHandle(n, { create: true })
    else await d.getFileHandle(n, { create: true })
  }
  async read(p: string, limit: number) {
    const f = await (await this.file(p)).getFile()
    if (f.size > limit * 1048576) throw Error('File exceeds ' + limit + ' MiB.')
    const bytes = new Uint8Array(await f.arrayBuffer())
    if (bytes.includes(0)) throw Error('Binary files are unsupported.')
    let value: string
    try {
      value = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    } catch {
      throw Error('Only UTF-8 text is editable.')
    }
    if (new Set(value.match(/\r\n|\n|\r/g)).size > 1 || /\r(?!\n)/.test(value))
      throw Error('Mixed or legacy line endings are unsupported.')
    return { value, time: f.lastModified, bom: bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 }
  }
  async write(path: string, value: string | Blob) {
    const stream = await (await this.file(path)).createWritable()
    try {
      await stream.write(value)
      await stream.close()
    } catch (e) {
      await stream.abort().catch(() => undefined)
      throw e
    }
  }
  async remove(path: string) {
    parts(path)
    await (await this.dir(parent(path))).removeEntry(valid(base(path)), { recursive: true })
  }
  async transfer(e: Entry, to: string, move: boolean, progress: (msg: string) => void) {
    const from = e.path
    parts(to)
    parts(from)
    if (
      !from ||
      (within(to.toLowerCase(), from.toLowerCase()) && from.toLowerCase() !== to.toLowerCase())
    )
      throw Error('Cannot transfer a folder into itself.')
    const source = e.dir ? await this.dir(from) : await this.file(from)
    const dest = await this.dir(parent(to))
    if (e.dir && (await (source as FileSystemDirectoryHandle).resolve(dest)) !== null)
      throw Error('Destination is within source.')
    const native = source as FileSystemHandle & {
      move?: (d: FileSystemDirectoryHandle, n: string) => Promise<void>
    }
    const caseOnly = from !== to && from.toLowerCase() === to.toLowerCase()
    if (caseOnly && move && native.move) {
      const match = (await this.list(parent(to))).find((item) => item.path === to)
      if (match) throw Error('Name already exists.')
      await native.move(dest, valid(base(to)))
      return
    }
    await this.vacant(to)
    if (move && native.move) {
      try {
        await native.move(dest, base(to))
        return
      } catch (err) {
        if (!(
          err instanceof DOMException && ['NotSupportedError', 'NotImplementedError'].includes(err.name)
        ))
          throw err
      }
    }
    const manifest = async (root: string, copy = false) => {
      const rows: string[] = []
      const visit = async (path: string, dir: boolean) => {
        const rel = path.slice(root.length),
          target = to + rel
        progress((copy ? 'Copying ' : 'Checking ') + path)
        if (copy) await this.create({ path: target, dir })
        if (dir) {
          rows.push('D' + rel)
          for (const child of await this.list(path)) await visit(child.path, child.dir)
        } else {
          const f = await (await this.file(path)).getFile()
          const hashes: string[] = []
          for (let i = 0; i < f.size; i += 4194304)
            hashes.push(
              new Uint8Array(
                await crypto.subtle.digest('SHA-256', await f.slice(i, i + 4194304).arrayBuffer()),
              ).join('.'),
            )
          rows.push(JSON.stringify([rel, f.size, hashes]))
          if (copy) await this.write(target, f)
        }
      }
      await visit(root, e.dir)
      return JSON.stringify(rows.sort())
    }
    try {
      const before = await manifest(from, true)
      if (before !== (await manifest(to)) || before !== (await manifest(from)))
        throw Error('Verification failed or source changed.')
      if (move) await this.remove(from)
    } catch (err) {
      throw Error(
        'Transfer incomplete. Inspect ' +
          to +
          ' and ' +
          from +
          ' before retrying. ' +
          (err instanceof Error ? err.message : String(err)),
        { cause: err },
      )
    }
  }
}
