import { AlertTriangle, Ban, Layers, Package, Palette, Shirt } from 'lucide-react'
import type { ShirtVariant } from '../../lib/supabase'

const numberFormat = new Intl.NumberFormat('es-CO')

export function ShirtInventorySummary({ variants, referenceCount, colorCount }: {
  variants: ShirtVariant[]; referenceCount: number; colorCount: number
}) {
  let total = 0
  let low = 0
  let out = 0
  for (const { stock } of variants) {
    total += stock
    if (stock === 0) out++
    else if (stock <= 5) low++
  }

  const metrics = [
    { label: 'Inventario total', value: total, unit: 'unidades', icon: Package, tone: 'primary' },
    { label: 'Referencias', value: referenceCount, icon: Layers },
    { label: 'Colores registrados', value: colorCount, icon: Palette },
    { label: 'Variantes (talla × color)', value: variants.length, icon: Shirt },
    { label: 'Stock bajo', value: low, icon: AlertTriangle, tone: 'warning' },
    { label: 'Agotadas', value: out, icon: Ban, tone: 'critical' },
  ]

  return <dl className="shirt-summary" aria-label="Indicadores de inventario">
    {metrics.map(({ label, value, unit, icon: Icon, tone }) => (
      <div className="shirt-metric" data-tone={tone} key={label}>
        <dt><Icon className="shirt-metric-icon" size={23} aria-hidden="true" />{label}</dt>
        <dd>{numberFormat.format(value)}{unit && <small> {unit}</small>}</dd>
      </div>
    ))}
  </dl>
}
