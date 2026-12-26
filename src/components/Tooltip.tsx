import { useEffect, useRef } from 'react'
import { shortcuts } from '../commands'
export function Tooltip() {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current!
    let timer: number
    function hide() {
      clearTimeout(timer)
      el.hidden = true
    }
    function show(e: Event) {
      hide()
      const target = (e.target as Element).closest<HTMLElement>('button[title]')
      if (!target || target.closest('dialog,.monaco-editor')) return
      timer = window.setTimeout(() => {
        if (!target.isConnected || document.querySelector('dialog[open],.dropdown')) return
        const box = target.getBoundingClientRect()
        el.textContent = [target.title, shortcuts[target.title]].filter(Boolean).join('   ')
        el.hidden = false
        el.style.left =
          Math.max(
            5,
            Math.min(innerWidth - el.offsetWidth - 5, box.left + box.width / 2 - el.offsetWidth / 2),
          ) + 'px'
        el.style.top =
          Math.max(
            4,
            box.bottom + el.offsetHeight + 8 > innerHeight
              ? box.top - el.offsetHeight - 6
              : box.bottom + 5,
          ) + 'px'
      }, 550)
    }
    const events = ['pointerout', 'focusout', 'pointerdown', 'keydown', 'scroll']
    events.forEach((n) => document.addEventListener(n, hide, true))
    document.addEventListener('pointerover', show)
    document.addEventListener('focusin', show)
    return () => {
      hide()
      events.forEach((n) => document.removeEventListener(n, hide, true))
      document.removeEventListener('pointerover', show)
      document.removeEventListener('focusin', show)
    }
  }, [])
  return <div hidden className="tip" role="tooltip" ref={ref} />
}
