import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'

export function ShirtSizeRow({ size, total, onAddColor, children }: {
  size: string; total: number; onAddColor: () => void; children: ReactNode
}) {
  const viewport = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })

  useEffect(() => {
    const el = viewport.current
    const content = track.current
    if (!el || !content) return
    const measure = () => {
      const left = el.scrollLeft > 1
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
      setEdges(prev => prev.left === left && prev.right === right ? prev : { left, right })
    }
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(el)
    observer?.observe(content)
    return () => {
      el.removeEventListener('scroll', measure)
      observer?.disconnect()
    }
  }, [])

  function scroll(direction: -1 | 1) {
    const el = viewport.current
    if (el) el.scrollBy({ left: direction * Math.max(el.clientWidth * 0.8, 1), behavior: 'auto' })
  }

  return <div className="shirt-size-row" role="row">
    <strong role="rowheader">{size}</strong>
    <div role="cell" className="shirt-size-colors">
      <button type="button" className="icon-btn" disabled={!edges.left} onClick={() => scroll(-1)} aria-label={`Colores anteriores, talla ${size}`}><ChevronLeft size={14} /></button>
      <div className="shirt-size-viewport" ref={viewport}>
        <div className="shirt-size-track" ref={track}>
          {children}
          <button type="button" className="color-cell shirt-add-variant" onClick={onAddColor} aria-label={`Agregar color a ${size}`}><Plus size={14} /> Agregar color</button>
        </div>
      </div>
      <button type="button" className="icon-btn" disabled={!edges.right} onClick={() => scroll(1)} aria-label={`Colores siguientes, talla ${size}`}><ChevronRight size={14} /></button>
    </div>
    <strong role="cell" className="size-total">{total}</strong>
  </div>
}
