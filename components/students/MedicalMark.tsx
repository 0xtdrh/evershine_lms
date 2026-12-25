'use client'

/**
 * Step 8 (owner 8/12): «⚕️» under a child's name on the attendance sheets. Tapping it opens the note in place
 * (GET /api/students/[id]/medical — logged); anyone else is refused and told who can open it.
 */
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'

export function MedicalMark({ studentId }: { studentId: string }) {
  const [note, setNote] = useState<string | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'refused'>('idle')
  const open = async () => {
    if (note != null) { setNote(null); return }
    setState('busy')
    try {
      const r = await fetchApi<{ medicalNotes: string | null }>(`/api/students/${studentId}/medical`)
      setNote(r.medicalNotes ?? '—'); setState('idle')
    } catch { setState('refused') }
  }
  return (
    <div className="mt-1 text-xs" data-testid="medical-mark">
      <button type="button" onClick={open} disabled={state === 'busy'} className="inline-flex min-h-8 items-center gap-1 rounded-md bg-rose-50 px-2 font-semibold text-rose-700">
        {state === 'busy' ? <Loader2 className="h-3 w-3 animate-spin" /> : '⚕️'} {L('Medical note', 'ملاحظة طبية')}
      </button>
      {note != null && <p className="mt-1 whitespace-pre-wrap break-words rounded-md bg-rose-50 p-2 text-rose-900" dir="auto">{note}</p>}
      {state === 'refused' && <p className="mt-1 text-rose-700">{L('Only management, the front desk and the child’s instructor can open it.', 'الإدارة والسكرتارية ومدرب الطفل بس اللي يفتحوها.')}</p>}
    </div>
  )
}
