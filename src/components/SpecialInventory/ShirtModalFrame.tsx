import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

export function ShirtModalFrame({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  const frame = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = frame.current
    if (!root) return
    const previous = document.activeElement
    const dialog = root.querySelector<HTMLElement>('[role="dialog"]')
    dialog?.setAttribute('tabindex', '-1')
    dialog?.focus({ preventScroll: true })
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div ref={frame} className="shirt-modal-frame" onClick={e => { if (e.target === e.currentTarget) onClick() }} onKeyDown={e => {
      if (e.key === 'Escape') { e.stopPropagation(); onClick(); return }
      if (e.key !== 'Tab') return
      const controls = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button, input, select, textarea, a[href], [tabindex="0"]'))
        .filter(element => !element.matches(':disabled, [tabindex="-1"], input[type="hidden"]'))
      const first = controls[0]
      const last = controls.at(-1)
      if (!first || (e.shiftKey && (document.activeElement === first || document.activeElement === e.currentTarget.querySelector('[role="dialog"]')))) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }}>{children}</div>, document.body,
  )
}
