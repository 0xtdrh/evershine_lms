/** Batch B (owner 5/12, c02) — reception mode, pure part. */
import { normalizeCardCode } from '@/lib/cards/rules'

/** How the typed text is read: a card / QR link, a mobile, a registration number, else a name. */
export function readQuery(raw: string): { kind: 'CARD' | 'PHONE' | 'REG' | 'NAME'; value: string } {
  const t = (raw ?? '').trim()
  const card = normalizeCardCode(t)
  if (/^(tn|esa)-qr-/i.test(card)) return { kind: 'CARD', value: card }
  const digits = t.replace(/[\s-]/g, '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  if (/^\+?\d{9,15}$/.test(digits)) return { kind: 'PHONE', value: digits }
  if (/^tn\/\d{4}\/\d+$/i.test(t)) return { kind: 'REG', value: t.toUpperCase() }
  return { kind: 'NAME', value: t }
}
