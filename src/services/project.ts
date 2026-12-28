import { account, api } from './account'
import { sort, type Entry, type Disk, type Provider } from './filesystem'
import { workspace, panel, read, tabs, report, refresh } from '../stores'
import { leave, inspect } from './workspace'
import { drafts, openFile, run } from './editor'
export type Project = {
  live?: boolean
  role?: string
  id: string
  name: string
  updatedAt: string
  _count?: { entries: number }
}
type Saved = { id: string; revision: number; text: string; dir: boolean }

class ProjectFiles implements Provider {
  constructor(
    readonly root: Project,
    readonly owner: string,
  ) {}
  get readonly() {
    return this.root.role === 'viewer'
  }
  get sharedMember() {
    return !!this.root.role && this.root.role !== 'owner'
  }
  async permission(): Promise<PermissionState> {
    return account.getState().session?.user.id === this.owner ? 'granted' : 'denied'
  }
  async request<T>(body: object) {
    if (account.getState().session?.user.id !== this.owner)
      throw Error('Sign in to the workspace account first.')
    return api<T>('workspaces/' + this.root.id, body)
  }
  async snapshot(signal: AbortSignal) {
    if (account.getState().session?.user.id !== this.owner)
      throw Error('Sign in with your workspace account first.')
    return api<{ entries: (Entry & { text: string })[] }>(
      'workspaces/' + this.root.id,
      { op: 'snapshot' },
      'POST',
      signal,
    )
  }
  async list(path: string) {
    const { entries } = await this.request<{ entries: Entry[] }>({ op: 'list', path })
    return entries.sort(sort)
  }
  watch() {
    let revision = -1
    const active = () => workspace.getState().fs === this
    const check = async () => {
      if (!active()) return
      let delay = 2000
      try {
        const state = await this.request<{ tree: number; role: string; name: string; live: boolean }>({
          op: 'status',
        })
        if (!active()) return
        const joining = state.live && !this.root.live
        if (
          state.tree !== revision ||
          this.root.role !== state.role ||
          this.root.name !== state.name ||
          joining
        ) {
          revision = state.tree
          Object.assign(this.root, state)
          workspace.setState({ permission: 'granted' })
          refresh()
          if (joining) run(inspect)
        }
      } catch {
        delay = 8000
      }
      if (active()) setTimeout(check, delay)
    }
    void check()
  }
  async create(e: Entry) {
    await this.request({ op: 'create', ...e })
  }
  async read(path: string, limit: number): Promise<Disk> {
    const { entry, live } = await this.request<{ entry: Saved | null; live: boolean }>({
      op: 'read',
      path,
    })
    if (!entry) throw new DOMException('Missing file', 'NotFoundError')
    if (entry.dir) throw new DOMException('Expected a file', 'TypeMismatchError')
    if (new Blob([entry.text]).size > limit * 1048576) throw Error('File exceeds the editor size limit.')
    const bom = entry.text.startsWith('\uFEFF')
    return {
      value: bom ? entry.text.slice(1) : entry.text,
      bom,
      time: Date.now(),
      collaboration: live ? { project: this.root.id, user: this.owner } : undefined,
      version: { id: entry.id, revision: entry.revision },
    }
  }
  async write(path: string, text: string, expected?: Disk) {
    if (!expected?.version) throw Error('Refresh to obtain the current file version.')
    const { revision } = await this.request<{ revision: number }>({
      op: 'write',
      path,
      text,
      ...expected.version,
    })
    return { id: expected.version.id, revision }
  }
  async remove(path: string, expected?: Entry) {
    await this.request({ op: 'remove', path, id: expected?.id, tree: expected?.tree })
  }
  async transfer(e: Entry, to: string, move: boolean) {
    await this.request({ op: 'transfer', path: e.path, id: e.id, tree: e.tree, to, move })
  }
}
export function openProject(project: Project, owner: string) {
  run(async () => {
    const fs = new ProjectFiles(project, owner)
    const id = 'server:' + owner + ':' + project.id
    if (workspace.getState().id === id) return
    await fs.list('')
    if (!(await leave())) return
    workspace.setState({ id, fs, permission: 'granted', busy: 'Opening…' })
    fs.watch()
    try {
      panel('Explorer')
      const saved = await read<{ paths: string[]; active?: string }>('session:' + id)
      const paths = new Set([...(saved?.paths ?? []), ...(await drafts())])
      if (saved?.active && paths.delete(saved.active)) paths.add(saved.active)
      for (const path of paths) await openFile(path).catch(report)
      if (!tabs.getState().active) panel('Explorer')
    } finally {
      workspace.setState({ busy: '' })
    }
  })
}
