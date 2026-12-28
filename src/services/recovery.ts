export function recoveryFile(path: string, value: string, bom: boolean) {
  const base = path.split(/[\\/]/).pop() ?? ''
  const name = [...base.replace(/[^\p{L}\p{N}._-]/gu, '_')]
    .slice(0, 56)
    .join('')
    .replace(/^\.+|\.+$/g, '')
  return new File([bom ? '\uFEFF' : '', value], 'CodyArc-' + (name || 'draft') + '.recovery.txt', {
    type: 'text/plain;charset=utf-8',
  })
}

export function download(file: File) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(file)
  try {
    link.download = file.name
    link.href = url
    document.body.append(link)
    link.click()
  } finally {
    link.remove()
    // Allow the browser to consume the URL after the click handler returns.
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}
