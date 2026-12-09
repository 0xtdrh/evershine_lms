'use client'

/**
 * Step 8 (owner 8/12): a parent / student phone that may arrive hidden («010•••••678»). The front desk presses «show the
 * number» → GET /api/students/[id]/phones?who=… (logged in «who saw what»), then it can call / WhatsApp. A full number is
 * shown as it is.
 */
import { useState } from 'react'
import { Eye, Loader2, Phone } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'

type Who = 'father' | 'mother' | 'student' | 'emergency' | 'guardian' | 'pickup'
const FIELD: Record<Who, string> = { father: 'fatherPhoneNumber', mother: 'motherPhoneNumber', student: 'phoneNumber', emergency: 'emergencyContact', guardian: 'guardianPhone', pickup: 'pickupPhone' }

export function SensitivePhone({ studentId, who, value, guardianId, personId }: { studentId: string; who: Who; value?: string | null; guardianId?: string; personId?: string }) {
  const [full, setFull] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!value || !value.trim()) return null
  const hidden = value.includes('•')
  const shown = full ?? (hidden ? null : value)

  const reveal = async () => {
    setBusy(true)
    try {
      const r = await fetchApi<Record<string, string | null>>(`/api/students/${studentId}/phones?who=${who}${guardianId ? `&g=${encodeURIComponent(guardianId)}` : ''}${personId ? `&p=${encodeURIComponent(personId)}` : ''}`)
      setFull(r[FIELD[who]] ?? '—')
    } catch (e) {
      notify.error(e instanceof Error ? e.message : L('Could not show the number', 'مقدرناش نظهر الرقم'))
    } finally { setBusy(false) }
  }

  if (!shown) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2" data-testid={`phone-hidden-${who}`}>
        <span dir="ltr" className="tabular-nums text-gray-500">{value}</span>
        <button type="button" onClick={reveal} disabled={busy} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
          {L('Show the number', 'اظهر الرقم')}
        </button>
      </span>
    )
  }
  const digits = shown.replace(/[^\d+]/g, '')
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <a href={`tel:${digits}`} dir="ltr" className="inline-flex items-center gap-1 tabular-nums text-gray-900 hover:text-indigo-700"><Phone className="h-3.5 w-3.5" />{shown}</a>
      {full && <span className="text-[11px] text-slate-400">{L('(opening is recorded)', '(الفتح بيتسجّل)')}</span>}
    </span>
  )
}
