export class Queue {
  private tail = Promise.resolve()
  run<T>(task: () => Promise<T>) {
    const next = this.tail.then(task)
    this.tail = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }
}
export function debounce(fn: () => void) {
  let timer: ReturnType<typeof setTimeout>
  return (delay?: number) => {
    clearTimeout(timer)
    if (delay !== undefined) timer = setTimeout(fn, delay)
  }
}
export function language(path: string) {
  const languages: Record<string, string> = {
    c: 'c',
    h: 'c',
    cpp: 'cpp',
    hpp: 'cpp',
    java: 'java',
    py: 'python',
    js: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    jsx: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    html: 'html',
    css: 'css',
    scss: 'scss',
    json: 'json',
    md: 'markdown',
    xml: 'xml',
    yaml: 'yaml',
    yml: 'yaml',
    sql: 'sql',
    sh: 'shell',
    php: 'php',
    go: 'go',
    rs: 'rust',
    txt: 'plaintext',
  }
  return languages[path.split('.').pop()!.toLowerCase()] ?? 'plaintext'
}
export const dirty = (current: string, saved: string) => current !== saved
