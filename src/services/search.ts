import { settings, workspace } from '../stores'
import { base } from './filesystem'
import { docs } from './editor'
export type Hit = { path: string; line?: number; text?: string; offset?: number }
export async function scan(
  signal: AbortSignal,
  query: string,
  quick: boolean,
  sensitive: boolean,
  word: boolean,
  push: (hits: Hit[]) => void,
) {
  const fs = workspace.getState().fs,
    s = settings.getState()
  if (!fs) return
  const skip = s.searchExclusions.split(',').map((x) => x.trim()),
    dirs = ['']
  const norm = (v: string) => (sensitive ? v : v.toLowerCase())
  let count = 0,
    skipped = 0
  const pattern = word
    ? new RegExp('\\b' + query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', sensitive ? '' : 'i')
    : null
  while (dirs.length && !signal.aborted) {
    for (const e of await fs.list(dirs.pop()!).catch(() => {
      skipped++
      return []
    })) {
      if (signal.aborted || count >= 1500) return skipped
      if (skip.includes(base(e.path))) continue
      if (e.dir) {
        dirs.push(e.path)
        continue
      }
      const path = e.path,
        hits: Hit[] = []
      if (quick) {
        if (norm(path).includes(norm(query))) hits.push({ path })
      } else
        try {
          const value =
            docs()
              .find((d) => d.path === path)
              ?.model.getValue() ?? (await fs.read(path, s.maximumMiB)).value
          const lines = value.split('\n')
          for (let i = 0; i < lines.length && count + hits.length < 1500; i++) {
            const at = pattern ? lines[i].search(pattern) : norm(lines[i]).indexOf(norm(query))
            if (at >= 0)
              hits.push({
                path,
                line: i + 1,
                offset: Math.min(at, 30),
                text: lines[i].slice(Math.max(0, at - 30), at + 100),
              })
          }
        } catch {
          skipped++
        }
      if (hits.length && !signal.aborted) {
        count += hits.length
        push(hits)
      }
    }
  }
  return skipped
}
