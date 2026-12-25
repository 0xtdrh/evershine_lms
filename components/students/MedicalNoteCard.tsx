'use client'

/**
 * Step 8 (owner 8/12): «⚕️ medical note» on the student page. The note never comes with the profile; management, the front desk and the
 * child's instructor open it here (GET /api/students/[id]/medical — every opening is logged). Others see that there is one.
 */
import { useState } from 'react'
import { Loader2, Stethoscope } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'

export function MedicalNoteCard({ studentId, hasMedical }: { studentId: string; hasMedical?: boolean }) {
  const [note, setNote] = useState<string | null>(null)
  const [state, setState] = useState<'idle' | 'busy' | 'refused'>('idle')
  if (!hasMedical) return null

  const open = async () => {
    setState('busy')
    try {
      const r = await fetchApi<{ medicalNotes: string | null }>(`/api/students/${studentId}/medical`)
      setNote(r.medicalNotes ?? '—'); setState('idle')
    } catch { setState('refused') }
  }

  return (
    <section className="rounded-2xl border border-rose-200 bg-rose-50 p-4" data-testid="medical-card">
      <div className="flex items-center gap-2">
        <Stethoscope className="h-5 w-5 text-rose-600" />
        <h3 className="flex-1 text-sm font-bold text-rose-900">⚕️ {L('Medical note', 'ملاحظة طبية')}</h3>
        {note == null && state !== 'refused' && (
          <button type="button" onClick={open} disabled={state === 'busy'} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-white px-3 text-xs font-semibold text-rose-700 shadow-sm">
            {state === 'busy' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{L('Open', 'افتح')}
          </button>
        )}
      </div>
      {note != null && <p className="mt-2 whitespace-pre-wrap break-words text-sm text-rose-900" dir="auto">{note}</p>}
      {note != null && <p className="mt-1 text-[11px] text-rose-500">{L('Opening the note is recorded.', 'فتح الملاحظة بيتسجّل.')}</p>}
      {state === 'refused' && <p className="mt-2 text-xs text-rose-700">{L('This child has a medical note. Only management, the front desk and the child’s instructor can open it.', 'الطفل ده عنده ملاحظة طبية. الإدارة والسكرتارية ومدرب الطفل بس اللي يقدروا يفتحوها.')}</p>}
    </section>
  )
}
