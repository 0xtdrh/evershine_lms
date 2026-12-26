'use client'

/** S1012 (owner 15/12): the notes written with «عندي ملاحظة» in the training copy — Super Admin / Admin. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { PracticeData } from '@/components/training/PracticeData'

interface Note { id: string; userName: string; role: string; page: string; screen: string; text: string; status: string; createdAt: string }

export default function TrainingNotesPage() {
  useI18n()
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: ['training-notes'], queryFn: () => fetchApi<Note[]>('/api/training-notes'), retry: false })
  const mark = useMutation({
    mutationFn: (v: { id: string; status: string }) => fetchApi('/api/training-notes', { method: 'PATCH', body: JSON.stringify(v) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['training-notes'] }),
  })
  const rows = data ?? []
  const fresh = rows.filter((r) => r.status !== 'DONE').length
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">💬 {L('Training notes', 'ملاحظات التدريب')}</h1>
          <p className="text-sm text-slate-500">{L(`${rows.length} notes · ${fresh} new`, `${rows.length} ملاحظة · ${fresh} جديدة`)}</p>
        </div>
        <a href="/api/training-notes?format=csv" className="min-h-10 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700">{L('Download (Excel)', 'نزّلها (Excel)')}</a>
      </div>
      <PracticeData />
      {isLoading && <p className="text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>}
      {error && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{L('Notes exist only in the training copy.', 'الملاحظات موجودة في نسخة التدريب بس.')}</p>}
      {!isLoading && !error && !rows.length && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">{L('No notes yet.', 'لسه مفيش ملاحظات.')}</p>}
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className={`space-y-1 rounded-2xl border p-3 ${r.status === 'DONE' ? 'border-slate-100 bg-slate-50 opacity-70' : 'border-amber-200 bg-white'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span className="font-semibold text-slate-700">{r.userName} · {r.role}</span>
              <span>{new Date(r.createdAt).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' })}</span>
            </div>
            <p className="whitespace-pre-wrap text-sm text-slate-900">{r.text}</p>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <a href={r.page} className="text-indigo-700 underline" dir="ltr">{r.page}</a>
              <span className="text-slate-400" dir="ltr">{r.screen}</span>
              <button type="button" disabled={mark.isPending} onClick={() => mark.mutate({ id: r.id, status: r.status === 'DONE' ? 'NEW' : 'DONE' })} className="min-h-9 rounded-lg border border-slate-200 px-3 font-semibold text-slate-700">{r.status === 'DONE' ? L('Mark new', 'رجّعها جديدة') : L('Done ✓', 'اتعملت ✓')}</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
