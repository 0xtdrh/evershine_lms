'use client'

/** Item 7: «build it» photos waiting for the instructor (top of the homework page): approve (the points count) or ask for a new one. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'

interface Row { id: string; student: string; group: string; lesson: string; task: string; points: number; createdAt: string }

const ROLE_NAME: Record<string, [string, string]> = { TEACHER: ['The group’s instructor', 'مدرب الجروب'], BRANCH_MANAGER: ['Branch manager', 'مدير الفرع'], ADMIN: ['Admin', 'الأدمن'], SECRETARY: ['Secretary', 'السكرتيرة'] }

/** Owner 3/12: who approves the photos (Super Admin / Admin change it). */
function WhoApproves() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['build-settings'], queryFn: () => fetchApi<{ approvers: string[]; canEdit: boolean; roles: string[] }>('/api/videos/interactive/build/settings'), retry: false })
  const save = useMutation({
    mutationFn: (approvers: string[]) => fetchApi('/api/videos/interactive/build/settings', { method: 'PUT', body: JSON.stringify({ approvers }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['build-settings'] }); qc.invalidateQueries({ queryKey: ['build-photos'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data?.canEdit) return null
  return (
    <details className="rounded-xl border border-slate-200 bg-white p-2 text-sm">
      <summary className="cursor-pointer font-semibold text-slate-700">⚙️ {L('Who approves «build it» photos', 'مين يوافق على صور «ابنيها»')}</summary>
      <div className="mt-2 flex flex-wrap gap-3">
        {data.roles.map((r) => (
          <label key={r} className="flex items-center gap-1.5"><input type="checkbox" className="h-4 w-4" checked={data.approvers.includes(r)} disabled={save.isPending}
            onChange={(e) => save.mutate(e.target.checked ? [...data.approvers, r] : data.approvers.filter((x) => x !== r))} />{L(ROLE_NAME[r]?.[0] ?? r, ROLE_NAME[r]?.[1] ?? r)}</label>
        ))}
      </div>
      <p className="mt-1 text-xs text-slate-500">{L('The Super Admin can always approve. The instructor sees his groups only; the others see the groups of their places.', 'السوبر أدمن يقدر دايمًا. المدرب بيشوف جروباته بس، والباقي جروبات أماكنهم.')}</p>
    </details>
  )
}

export function BuildPhotosPanel() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['build-photos'], queryFn: () => fetchApi<Row[]>('/api/videos/interactive/build'), retry: false })
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [big, setBig] = useState<string | null>(null)
  const act = useMutation({
    mutationFn: (v: { id: string; approve: boolean }) => fetchApi('/api/videos/interactive/build', { method: 'PATCH', body: JSON.stringify({ ...v, note: notes[v.id] || null }) }),
    onSuccess: (_r, v) => { notify.success(v.approve ? L('Approved — the points count', 'اتوافق — الدرجة اتحسبت') : L('Asked for a new photo', 'اتطلبت صورة جديدة')); qc.invalidateQueries({ queryKey: ['build-photos'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data?.length) return <WhoApproves />
  return (
    <section id="build-photos" className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3">
      <WhoApproves />
      <h2 className="font-bold text-amber-900">🧱 {L('«Build it» photos to check', 'صور البنا مستنياك')} ({data.length})</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        {data.map((r) => (
          <div key={r.id} className="space-y-2 rounded-xl bg-white p-2 text-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <button type="button" onClick={() => setBig(big === r.id ? null : r.id)} className="block w-full"><img src={`/api/videos/interactive/build/${r.id}`} alt="" className={`${big === r.id ? 'max-h-[70dvh]' : 'h-40'} w-full rounded-lg bg-slate-100 object-contain`} /></button>
            <p className="font-semibold text-slate-900">{r.student} <span className="font-normal text-slate-500">· {r.group}</span></p>
            <p className="text-xs text-slate-500">{r.lesson} — {r.task} · {r.points} {L('pt', 'درجة')}</p>
            <input className="h-10 w-full rounded-lg border border-slate-200 px-2 text-sm" placeholder={L('Note (if a new photo is needed)', 'ملحوظة (لو محتاج صورة جديدة)')} value={notes[r.id] ?? ''} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />
            <div className="flex gap-2">
              <button type="button" disabled={act.isPending} onClick={() => act.mutate({ id: r.id, approve: true })} className="min-h-10 flex-1 rounded-full bg-emerald-600 text-xs font-semibold text-white">{L('Approve ✔', 'تمام ✔')}</button>
              <button type="button" disabled={act.isPending} onClick={() => act.mutate({ id: r.id, approve: false })} className="min-h-10 flex-1 rounded-full border border-amber-300 bg-white text-xs font-semibold text-amber-800">{L('New photo please', 'عيد الصورة')}</button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
