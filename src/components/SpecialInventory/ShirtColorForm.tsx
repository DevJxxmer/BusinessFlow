import { useState, type FormEvent } from 'react'
import { Plus } from 'lucide-react'

export const DEFAULT_SHIRT_COLOR = '#2563EB'
export const SHIRT_HEX_PATTERN = /^#[0-9a-f]{6}$/i

export function ShirtColorFields({ name, hex, onName, onHex, disabled }: {
  name: string; hex: string; onName: (value: string) => void; onHex: (value: string) => void; disabled: boolean
}) {
  const preview = SHIRT_HEX_PATTERN.test(hex.trim()) ? hex.trim().toLowerCase() : DEFAULT_SHIRT_COLOR.toLowerCase()
  return <fieldset className="shirt-color-fields" disabled={disabled}>
    <label className="shirt-color-name">Nombre del color<input required placeholder="Ej.: Verde oliva" value={name} onChange={e => onName(e.target.value)} /></label>
    <label>Paleta<input type="color" value={preview} onChange={e => onHex(e.target.value.toUpperCase())} /></label>
    <label>Código hexadecimal<input required value={hex} onChange={e => onHex(e.target.value)} /></label>
    <p className="shirt-color-preview"><span className="color-swatch" style={{ background: preview }} aria-hidden="true" /> Vista previa</p>
  </fieldset>
}

export function ShirtColorForm({ onRegister }: { onRegister: (name: string, hex: string) => Promise<string | null> }) {
  const [name, setName] = useState('')
  const [hex, setHex] = useState(DEFAULT_SHIRT_COLOR)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (saving) return
    setStatus('')
    const normalizedName = name.trim()
    const normalizedHex = hex.trim().toUpperCase()
    if (!normalizedName || !SHIRT_HEX_PATTERN.test(normalizedHex)) {
      setError('Indica un nombre y un código hexadecimal de seis dígitos (por ejemplo, #2563EB).')
      return
    }
    setSaving(true)
    setError('')
    try {
      const result = await onRegister(normalizedName, normalizedHex)
      if (result) setError(result)
      else { setName(''); setHex(DEFAULT_SHIRT_COLOR); setStatus(`${normalizedName}: color registrado.`) }
    } catch {
      setError('No se pudo registrar el color. Inténtalo de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  return <form className="shirt-color-form" onSubmit={submit}>
    <ShirtColorFields name={name} hex={hex} onName={setName} onHex={setHex} disabled={saving} />
    {error && <p role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
    <button type="submit" className="primary-button" disabled={saving}><Plus size={16} /> {saving ? 'Registrando…' : 'Registrar color'}</button>
  </form>
}
