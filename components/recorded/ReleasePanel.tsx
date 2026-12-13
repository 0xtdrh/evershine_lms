'use client'

/**
 * S904–S910 (owner 12/12): «Lessons & updates» of one recorded course, on /dashboard/recorded → Courses.
 * - S908: every lesson of the newest version with «out» / «comes out on …» / «no date», and its day + time (Cairo) set here.
 * - S910 + S904: what «move everyone to the newest version» will do, then the move (finished parts move with them).
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { ask } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { Loader2 } from 'lucide-react'

interface Row { id: string; number: number; titleEn: string; titleAr: string; releaseAt: string | null; day: string; time: string; state: 'NONE' | 'RELEASED' | 'WAITING' }
interface Preview { edition: { number: number }; groups: number; students: number; ticksMoved: number; added: number; removed: number; removedWithProgress: number; addedLessons: { number: number; titleEn: string; titleAr: string }[]; text: { en: string; ar: string } }
interface Data { edition: { id: string; number: number }; sessions: Row[]; preview: Preview; canEdit?: boolean }

const when = (iso: string) => new Date(iso).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'long', day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' }).replace(/\u200f/g, '')

function LessonRow({ r, canEdit, onSaved }: { r: Row; canEdit: boolean; onSaved: () => void }) {
  const { pick } = useI18n()
  const [day, setDay] = useState(r.day)
  const [time, setTime] = useState(r.time || '18:00')
  const save = useMutation({
    mutationFn: (body: { day: string | null; time?: string }) => fetchApi('/api/recorded/release', { method: 'PUT', body: JSON.stringify({ sessionId: r.id, ...body }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  const changed = day !== r.day || (day && time !== r.time)
  return (
    <li className="space-y-1.5 rounded-lg border border-slate-200 p-2" data-testid="release-row">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-0 font-medium text-slate-900">{r.number}. {pick(r.titleEn, r.titleAr) || L(`Lesson ${r.number}`, `الدرس ${r.number}`)}</span>
        {r.state === 'RELEASED' && <StatusPill tone="good">{L('Out', 'نزل')}</StatusPill>}
        {r.state === 'WAITING' && <StatusPill tone="new">{L('Comes out', 'هينزل')} {when(r.releaseAt!)}</StatusPill>}
        {r.state === 'NONE' && <StatusPill tone="neutral">{L('No date (open)', 'من غير ميعاد (مفتوح)')}</StatusPill>}
      </div>
      {canEdit && r.state !== 'RELEASED' && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Input type="date" className="h-9 w-40" value={day} onChange={(e) => setDay(e.target.value)} aria-label={L('Release day', 'يوم النزول')} />
          <Input type="time" className="h-9 w-32" value={time} onChange={(e) => setTime(e.target.value)} aria-label={L('Release time (Cairo)', 'ساعة النزول (القاهرة)')} />
          <Button size="sm" className="h-9" disabled={!day || !changed || save.isPending} onClick={() => save.mutate({ day, time })}>{L('Save', 'احفظ')}</Button>
          {r.releaseAt && <Button size="sm" variant="ghost" className="h-9" disabled={save.isPending} onClick={() => { setDay(''); save.mutate({ day: null }) }}>{L('Open it now', 'افتحه دلوقتي')}</Button>}
        </div>
      )}
    </li>
  )
}

export function ReleasePanel({ levelId, canEdit }: { levelId: string; canEdit: boolean }) {
  const qc = useQueryClient()
  const { pick } = useI18n()
  const [tell, setTell] = useState(true)
  const { data, isLoading, error } = useQuery({ queryKey: ['recorded-release', levelId], queryFn: () => fetchApi<Data>(`/api/recorded/release?levelId=${levelId}`) })
  // the server says whether this person may change it (every place + update), so a branch secretary only reads
  canEdit = canEdit && data?.canEdit !== false
  const refresh = () => qc.invalidateQueries({ queryKey: ['recorded-release', levelId] })
  const move = useMutation({
    mutationFn: () => fetchApi<{ moved: number; ticksMoved: number; told: number }>('/api/recorded/release/move', { method: 'POST', body: JSON.stringify({ levelId, notify: tell }) }),
    onSuccess: (r) => { notify.success(L(`Moved ${r.moved} subscriber(s)`, `اتنقل ${arCount(r.moved, AR_NOUN.student)}`)); refresh(); qc.invalidateQueries({ queryKey: ['recorded'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  // S911 (owner 13/12): one press changes the lessons of many people, so ask first
  const confirmMove = async (n: number) => {
    const tellText = tell ? L(' The families will be told.', ' والعيلات هيوصلها إشعار.') : ''
    if (await ask(L(`Move ${n} subscriber(s) to the newest version?${tellText}`, `هتنقل ${arCount(n, AR_NOUN.student)} للنسخة الأحدث — متأكد؟${tellText}`), { yes: L('Move', 'انقل') })) move.mutate()
  }
  if (isLoading) return <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
  if (error || !data) return <p className="text-xs text-rose-700">{(error as Error | null)?.message ?? L('Could not load', 'مقدرناش نحمّل')}</p>
  const p = data.preview
  return (
    <div className="mt-2 space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 text-sm" data-testid="release-panel">
      <p className="text-xs text-slate-600">{L(`Lessons of the newest version (v${data.edition.number}). A lesson with a date stays locked for students until then; the families are told that morning.`, `دروس آخر نسخة (v${data.edition.number}). الدرس اللي ليه ميعاد بيفضل مقفول للطلاب لحد الميعاد، والعيلات بيوصلها تنبيه الصبح.`)}</p>
      <ul className="space-y-1.5">{data.sessions.map((r) => <LessonRow key={`${r.id}:${r.releaseAt}`} r={r} canEdit={canEdit} onSaved={refresh} />)}</ul>
      {/* S904 + S910: subscribers still on an older version */}
      {p.groups > 0 ? (
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900" data-testid="release-move">
          <p className="font-semibold">{L('Subscribers on an older version', 'مشتركين لسه على نسخة أقدم')}</p>
          <p>{pick(p.text.en, p.text.ar)}</p>
          {p.addedLessons.length > 0 && <p>{L('New:', 'الجديد:')} {p.addedLessons.map((s) => `${s.number}. ${pick(s.titleEn, s.titleAr)}`).join(' · ')}</p>}
          {canEdit && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1"><input type="checkbox" checked={tell} onChange={(e) => setTell(e.target.checked)} /> {L('Tell the families', 'بلّغ العيلات')}</label>
              <Button size="sm" disabled={move.isPending} onClick={() => void confirmMove(p.students)}>{move.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : L('Move everyone to the newest version', 'انقل كل المشتركين للنسخة الأحدث')}</Button>
            </div>
          )}
        </div>
      ) : (
        <p className="text-xs text-emerald-700">✓ {L('Every subscriber reads the newest version.', 'كل المشتركين على آخر نسخة.')}</p>
      )}
    </div>
  )
}
