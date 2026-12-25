'use client'

/** S2664 (owner 25/12): «allergy or a health condition» — the family writes it, may change it any time. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { HEALTH_MAX } from '@/lib/validation/health'

/** The box itself: the same words in every form that adds a child. */
export function HealthField({ value, onChange, className = '' }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <label className="block text-sm">
      {L('Allergy or a health condition? (optional)', 'عنده حساسية أو حالة صحية؟ (اختياري)')}
      <textarea data-private rows={2} maxLength={HEALTH_MAX} value={value} onChange={(e) => onChange(e.target.value)} className={className} data-testid="health-field" placeholder={L('For example: peanut allergy, asthma', 'مثلًا: حساسية من الفول السوداني، ربو')} />
      <span className="mt-0.5 block text-xs text-slate-500">{L('Only the child\'s instructor, the front desk and the manager see it.', 'بيشوفها مدرب الطفل والسكرتارية والمدير بس.')}</span>
    </label>
  )
}

export function HealthNoteForm({ person, onSaved }: { person: string; onSaved: () => void }) {
  const qc = useQueryClient()
  const key = ['family-health', person]
  const { data, isError } = useQuery({ queryKey: key, queryFn: () => fetchApi<{ note: string | null }>(`/api/guardian-portal/family/health?person=${encodeURIComponent(person)}`), retry: false })
  const [typed, setTyped] = useState<string | null>(null)
  const v = typed ?? data?.note ?? ''
  const save = useMutation({
    mutationFn: () => fetchApi('/api/guardian-portal/family/health', { method: 'PUT', body: JSON.stringify({ person, note: v.trim() || null }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: key }); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isError) return <p className="text-sm text-slate-600">{L('To see or change this, call the branch.', 'عشان تشوف ده أو تعدّله، كلّم الفرع.')}</p>
  if (!data) return <div className="h-28 animate-pulse rounded-2xl bg-slate-100" />
  return (
    <div className="space-y-3">
      <HealthField value={v} onChange={setTyped} className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm" />
      <button type="button" disabled={save.isPending || v.trim() === (data.note ?? '')} onClick={() => save.mutate()} data-testid="health-save" className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white disabled:opacity-50">
        {save.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{L('Save', 'احفظ')}
      </button>
    </div>
  )
}
