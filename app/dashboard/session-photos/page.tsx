'use client'

/** S2402: photos waiting for a manager + what is shown, hidden or picked for our page. Design: docs/design-session-album.md. */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { shortDay } from '@/lib/dates/session-day'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlFilters } from '@/hooks/use-url-filters'
import { AccessDenied } from '@/components/AccessDenied'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { KeyNumbers } from '@/components/ui/key-numbers'
import { FilterBar } from '@/components/ui/filter-bar'
import { ListEmpty } from '@/components/ui/list-empty'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PhotoCard, type TeamPhoto } from '@/components/albums/PhotoCard'
import type { AlbumSettings } from '@/lib/albums/rules'
import { Camera, Settings2 } from 'lucide-react'

interface Data { ready: boolean; rows: TeamPhoto[]; totals: { pending: number; approved: number; hidden: number }; settings: AlbumSettings; canSet: boolean }
const FILTERS = { status: 'PENDING' }

export default function SessionPhotosPage() {
  const { role, ready } = useMyPermissions()
  const [f, setF, reset] = useUrlFilters(FILTERS)
  const [settings, setSettings] = useState(false)
  const allowed = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'].includes(String(role))
  const q = useQuery({ queryKey: ['album', 'check', f.status], queryFn: () => fetchApi<Data>(`/api/albums/check?status=${f.status}`), enabled: ready && allowed })
  if (!ready) return <PageFrame><PageSkeleton variant="list" /></PageFrame>
  if (!allowed) return <AccessDenied />
  const d = q.data, chip = (key: string, label: string) => ({ key, label, active: f.status === key, onClick: () => setF({ status: key }) })
  return (
    <PageFrame>
      <PageHeader icon={Camera} title={L('Session photos', 'صور الحصص')} help={L('Look at each photo before the families and the partner see it.', 'بص على كل صورة قبل ما الأهالي والشريك يشوفوها.')} more={d?.canSet ? [{ label: L('Settings', 'الإعدادات'), icon: Settings2, onClick: () => setSettings(true) }] : []} />
      {q.isError ? <ListEmpty failed title={L('The photos did not load', 'الصور ماحمّلتش')} onRetry={() => q.refetch()} /> : (
        <>
          {d && !d.ready && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{L('Photos storage is not connected: nothing can be uploaded or shown.', 'مكان حفظ الصور مش متوصّل: مفيش صور هتترفع أو تظهر.')}</p>}
          <KeyNumbers loading={q.isLoading} items={d ? [
            { key: 'PENDING', label: L('Waiting for you', 'مستنياك'), value: d.totals.pending, tone: d.totals.pending ? 'wait' : 'good', active: f.status === 'PENDING', onClick: () => setF({ status: 'PENDING' }) },
            { key: 'APPROVED', label: L('Shown', 'ظاهرة'), value: d.totals.approved, active: f.status === 'APPROVED', onClick: () => setF({ status: 'APPROVED' }) },
            { key: 'HIDDEN', label: L('Hidden', 'مخفية'), value: d.totals.hidden, active: f.status === 'HIDDEN', onClick: () => setF({ status: 'HIDDEN' }) },
          ] : []} />
          <FilterBar active={0} onReset={reset} quick={[chip('PENDING', L('Waiting', 'مستنية')), chip('APPROVED', L('Shown', 'ظاهرة')), chip('MARKETING', L('For our page', 'لصفحتنا')), chip('HIDDEN', L('Hidden', 'مخفية')), chip('GAPS', L('What is missing', 'إيه الناقص'))]} />
          {f.status === 'GAPS' ? <Gaps /> : q.isLoading ? <PageSkeleton variant="list" title={false} /> : d?.rows.length ? <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{d.rows.map((p) => <PhotoCard key={p.id} p={p} manager showGroup />)}</div>
            : <ListEmpty good={f.status === 'PENDING'} title={f.status === 'PENDING' ? L('Nothing waiting for you', 'مفيش صور مستنياك') : L('No photos here', 'مفيش صور هنا')} hint={L('Instructors add photos from the attendance screen of the session.', 'المدربين بيضيفوا الصور من شاشة حضور الحصة.')} />}
        </>
      )}
      {d && settings && <SettingsSheet now={d.settings} onClose={() => setSettings(false)} />}
    </PageFrame>
  )
}

interface GapRow { groupId: string; group: string; place: string }
/** S2494: sessions with no photos, and groups whose families did not answer yet. */
function Gaps() {
  const ar = useI18n().locale === 'ar'
  const q = useQuery({ queryKey: ['album', 'gaps'], queryFn: () => fetchApi<{ sessions: (GapRow & { date: string })[]; answers: (GapRow & { total: number; missing: number })[] }>('/api/albums/gaps') })
  if (q.isLoading) return <PageSkeleton variant="list" title={false} />
  if (!q.data) return <ListEmpty failed title={L('It did not load', 'ماحمّلش')} onRetry={() => q.refetch()} />
  const { sessions, answers } = q.data
  const line = (key: string, href: string, a: string, b: string, end: string) => <Link key={key} href={href} className="flex min-h-12 items-center justify-between gap-3 border-b border-slate-100 py-2 text-sm last:border-0 hover:bg-slate-50"><span className="min-w-0"><span className="block font-medium text-slate-900">{a}</span><span className="block text-xs text-slate-500">{b}</span></span><span className="shrink-0 text-xs font-semibold text-slate-700">{end}</span></Link>
  return (
    <div className="grid items-start gap-3 lg:grid-cols-2" data-testid="album-gaps">
      <section className="rounded-2xl border border-slate-200 bg-white p-4"><h2 className="text-sm font-bold">{L('Sessions with no photos (last 14 days)', 'حصص من غير صور (آخر 14 يوم)')}</h2>{sessions.length ? sessions.map((s) => line(`${s.groupId}|${s.date}`, `/dashboard/attendance/sections?classSectionId=${s.groupId}&date=${s.date}`, s.group, s.place, shortDay(s.date, ar))) : <ListEmpty compact good title={L('None', 'مفيش')} />}</section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4"><h2 className="text-sm font-bold">{L('Families who did not answer about photos', 'أهالي ماردّوش على التصوير')}</h2>{answers.length ? answers.map((g) => line(g.groupId, `/dashboard/groups?group=${g.groupId}`, g.group, g.place, L(`${g.missing} of ${g.total}`, `${g.missing} من ${g.total}`))) : <ListEmpty compact good title={L('Everybody answered', 'كلهم ردّوا')} />}</section>
    </div>
  )
}

function SettingsSheet({ now, onClose }: { now: AlbumSettings; onClose: () => void }) {
  const qc = useQueryClient()
  const [v, setV] = useState(now)
  const save = useMutation({ mutationFn: () => fetchApi('/api/albums/settings', { method: 'PUT', body: JSON.stringify(v) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); void qc.invalidateQueries({ queryKey: ['album'] }); onClose() }, onError: (e: Error) => notify.error(e.message) })
  const tick = (key: 'on' | 'check', label: string) => <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.checked })} />{label}</label>
  return (
    <BottomSheet open onClose={onClose} title={L('Session album settings', 'إعدادات ألبوم الحصة')}>
      <div className="space-y-3">
        {tick('on', L('The album is on', 'الألبوم شغّال'))}
        {tick('check', L('A manager looks at an instructor’s photo first', 'المدير يبص على صورة المدرب الأول'))}
        <label className="block space-y-1 text-sm"><span>{L('Photos in one session, at most (1–30)', 'أقصى عدد صور في الحصة (1–30)')}</span><Input type="number" inputMode="numeric" min={1} max={30} className="h-11" value={v.perSession} onChange={(e) => setV({ ...v, perSession: Number(e.target.value) })} /></label>
        <Button className="h-11 w-full" disabled={save.isPending || v.perSession < 1 || v.perSession > 30} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>
      </div>
    </BottomSheet>
  )
}
