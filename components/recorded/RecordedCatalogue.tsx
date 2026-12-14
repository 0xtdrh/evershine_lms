'use client'

/**
 * The recorded-courses catalogue: price and days per level, lessons open or in order, exam, certificate, free for everyone.
 * Used by Recorded courses (all levels) and by the courses page (one course) — 13/12.
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { formatDateL } from '@/lib/i18n/money'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { ReleasePanel } from '@/components/recorded/ReleasePanel'
import { DripEditor, dripPayload, EMPTY_DRIP, type DripForm } from '@/components/recorded/DripEditor'

interface Course { id: string; levelId: string; level: string; subscriptionPrice: number | null; subscriptionDays: number | null; oneTimePrice: number | null; openMode: string; examRequired: boolean; autoReveal: boolean; giftForProspects?: boolean; isActive: boolean; hasExam: boolean; unprotectedVideos: number; published?: boolean; videoDevices: number | null; openToAll?: boolean; openCampusIds?: string[] | null; openTrackIds?: string[] | null; openMinAge?: number | null; openMaxAge?: number | null; openFrom?: string | null; openUntil?: string | null; upsellLevelId?: string | null }
interface Ref { id: string; name: string }
interface OpenReport { started: number; finished: number; booked: number; conversionPct: number; rows: { studentId: string; name: string; reg: string; branch: string; startedAt: string; progress: { pct: number } | null; booked: boolean }[] }
interface LevelRow { id: string; name: string; subject: { name: string } }

const sel = 'h-9 rounded-md border border-slate-200 bg-white px-2 text-sm'
const lab = 'block text-xs text-slate-500'

/** A gift course for new families: who asked, who finished, who booked after. The numbers had no screen (final test 14/12). */
function GiftNumbers({ levelId }: { levelId: string }) {
  const { data: g } = useQuery({ queryKey: ['gift-report', levelId], queryFn: () => fetchApi<{ total: number; fromAccounts: number; fromWebsite: number; finished: number; booked: number }>(`/api/recorded/gift-report/${levelId}`) })
  return (
    <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
      🎁 {L('Gift for new families', 'هدية للعائلات الجديدة')}
      {g && <b>{g.total === 0 ? L(' · nobody took it yet', ' · لسه محدش أخدها') : L(` · ${g.total} took it (${g.fromAccounts} from accounts, ${g.fromWebsite} from the website) · finished ${g.finished} · booked after ${g.booked}`, ` · أخدها ${g.total} (${g.fromAccounts} من الحسابات، ${g.fromWebsite} من الموقع) · خلّصها ${g.finished} · حجز بعدها ${g.booked}`)}</b>}
    </p>
  )
}

/** `levelIds` = only these levels (the courses page shows one course); none = the whole catalogue. */
export function RecordedCatalogue({ canEdit, onOpen, levelIds }: { canEdit: boolean; onOpen?: (level: string) => void; levelIds?: string[] }) {
  const qc = useQueryClient()
  const { data: all } = useQuery({ queryKey: ['recorded-courses'], queryFn: () => fetchApi<Course[]>('/api/recorded/courses') })
  const data = levelIds ? all?.filter((c) => levelIds.includes(c.levelId)) : all
  const { data: enrolled } = useQuery({ queryKey: ['recorded'], queryFn: () => fetchApi<{ level: string; state: string }[]>('/api/recorded') })
  const countOf = (level: string) => (enrolled ?? []).filter((r) => r.level === level && r.state !== 'EXPIRED').length
  const { data: allLevels } = useQuery({ queryKey: ['levels-all'], queryFn: () => fetchApi<LevelRow[]>('/api/levels') })
  const levels = levelIds ? allLevels?.filter((l) => levelIds.includes(l.id)) : allLevels
  const empty = { levelId: '', subscriptionPrice: '', subscriptionDays: '30', oneTimePrice: '', openMode: 'ALL', examRequired: true, autoReveal: false, videoDevices: '', openToAll: false, openCampusIds: [] as string[], openTrackIds: [] as string[], openMinAge: '', openMaxAge: '', openFrom: '', openUntil: '', upsellLevelId: '', drip: EMPTY_DRIP as DripForm, giftForProspects: false, giftSeats: '', giftRewardPercent: '', giftRewardDays: '7', giftTestSlug: '' }
  const { data: campuses } = useQuery({ queryKey: ['campuses-rec'], queryFn: () => fetchApi<Ref[]>('/api/campuses') })
  const { data: tracks } = useQuery({ queryKey: ['tracks-rec'], queryFn: () => fetchApi<Ref[]>('/api/tracks') })
  const [report, setReport] = useState<string | null>(null)
  const { data: rep } = useQuery({ queryKey: ['open-report', report], queryFn: () => fetchApi<OpenReport>(`/api/recorded/open/report?levelId=${report}`), enabled: !!report })
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  const [f, setF] = useState(empty)
  const [release, setRelease] = useState<string | null>(null)
  const n = (v: string) => (v === '' ? null : Number(v))
  const save = useMutation({
    mutationFn: () => fetchApi('/api/recorded/courses', { method: 'POST', body: JSON.stringify({ ...f, subscriptionPrice: n(f.subscriptionPrice), subscriptionDays: n(f.subscriptionDays), oneTimePrice: f.openToAll ? 0 : n(f.oneTimePrice), videoDevices: n(f.videoDevices), openMinAge: n(f.openMinAge), openMaxAge: n(f.openMaxAge), openFrom: f.openFrom || null, openUntil: f.openUntil || null, upsellLevelId: f.upsellLevelId || null, drip: dripPayload(f.drip), giftForProspects: f.giftForProspects, giftSeats: n(f.giftSeats), giftRewardPercent: n(f.giftRewardPercent), giftRewardDays: n(f.giftRewardDays), giftTestSlug: f.giftTestSlug || null, ...(f.openToAll && { subscriptionPrice: null }) }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setF(empty); qc.invalidateQueries({ queryKey: ['recorded-courses'] }) }, onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="space-y-4">
      {canEdit && (
        <Card><CardContent className="space-y-3 pt-4 text-sm">
          <div className="flex flex-wrap items-end gap-2">
            <label className="space-y-1"><span className={lab}>{L('Level (its curriculum is the course)', 'المستوى (منهجه هو الكورس)')}</span>
              <select className={sel} value={f.levelId} onChange={(e) => setF({ ...f, levelId: e.target.value })}><option value="">—</option>{(levels ?? []).map((l) => <option key={l.id} value={l.id}>{l.subject?.name} — {l.name}</option>)}</select></label>
            <label className="space-y-1"><span className={lab}>{L('Subscription price', 'سعر الاشتراك')}</span><Input type="number" min={0} className="h-9 w-28" value={f.subscriptionPrice} onChange={(e) => setF({ ...f, subscriptionPrice: e.target.value })} /></label>
            <label className="space-y-1"><span className={lab}>{L('Days', 'الأيام')}</span><Input type="number" min={1} className="h-9 w-20" value={f.subscriptionDays} onChange={(e) => setF({ ...f, subscriptionDays: e.target.value })} /></label>
            <label className="space-y-1"><span className={lab}>{L('One-time price', 'سعر الشراء مرة واحدة')}</span><Input type="number" min={0} className="h-9 w-28" value={f.oneTimePrice} onChange={(e) => setF({ ...f, oneTimePrice: e.target.value })} /></label>
            <label className="space-y-1"><span className={lab}>{L('Devices at once (empty = setting)', 'أجهزة في نفس الوقت (فاضي = الإعداد)')}</span><Input type="number" min={1} max={10} className="h-9 w-28" value={f.videoDevices} onChange={(e) => setF({ ...f, videoDevices: e.target.value })} /></label>
            <label className="space-y-1"><span className={lab}>{L('Lessons', 'الدروس')}</span>
              <select className={sel} value={f.openMode} onChange={(e) => setF({ ...f, openMode: e.target.value })}><option value="ALL">{L('All open', 'مفتوحة كلها')}</option><option value="PREVIOUS">{L('In order', 'بالترتيب')}</option></select></label>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-1"><input type="checkbox" checked={f.examRequired} onChange={(e) => setF({ ...f, examRequired: e.target.checked })} /> {L('The certificate needs the final exam', 'الشهادة لازم امتحان نهائي')}</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={f.autoReveal} onChange={(e) => setF({ ...f, autoReveal: e.target.checked })} /> {L('Show the certificate at once (else it stays hidden until revealed)', 'اظهر الشهادة على طول (وإلا تفضل مخفية لحد ما تتظهر)')}</label>
          </div>
          {/* S73 (owner 29/11): lessons open little by little */}
          <DripEditor value={f.drip} onChange={(drip) => setF({ ...f, drip })} />
          {/* 9-ب (owner 24/11 + «تطوير» 29/11): a free course open to every student */}
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-amber-900"><input type="checkbox" checked={f.openToAll} onChange={(e) => setF({ ...f, openToAll: e.target.checked })} /> {L('Free and open to every student (no booking)', 'مجاني ومفتوح لكل الطلاب (من غير حجز)')}</label>
            {f.openToAll && (
              <div className="space-y-2 text-xs">
                <p className="text-slate-600">{L('It shows in «My lessons» for every student we have; the student joins with one press (no invoice). Leave the limits empty = everyone.', 'بيظهر في «دروسي» لكل طالب عندنا، والطالب بيدخله بدوسة (من غير فاتورة). سيب الحدود فاضية = الكل.')}</p>
                <div><span className={lab}>{L('Branches', 'الفروع')}</span><div className="flex flex-wrap gap-1">{(campuses ?? []).map((c) => <button key={c.id} type="button" onClick={() => setF({ ...f, openCampusIds: toggle(f.openCampusIds, c.id) })} className={`min-h-8 rounded-full border px-2 ${f.openCampusIds.includes(c.id) ? 'border-[#1E7FA0] bg-sky-50' : 'border-slate-200 bg-white'}`}>{c.name}</button>)}</div></div>
                <div><span className={lab}>{L('Students of these tracks', 'طلاب التراكات دي')}</span><div className="flex flex-wrap gap-1">{(tracks ?? []).map((t) => <button key={t.id} type="button" onClick={() => setF({ ...f, openTrackIds: toggle(f.openTrackIds, t.id) })} className={`min-h-8 rounded-full border px-2 ${f.openTrackIds.includes(t.id) ? 'border-[#1E7FA0] bg-sky-50' : 'border-slate-200 bg-white'}`}>{t.name}</button>)}</div></div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="space-y-1"><span className={lab}>{L('Age from', 'السن من')}</span><Input type="number" min={2} max={99} className="h-9 w-20" value={f.openMinAge} onChange={(e) => setF({ ...f, openMinAge: e.target.value })} /></label>
                  <label className="space-y-1"><span className={lab}>{L('to', 'لحد')}</span><Input type="number" min={2} max={99} className="h-9 w-20" value={f.openMaxAge} onChange={(e) => setF({ ...f, openMaxAge: e.target.value })} /></label>
                  <label className="space-y-1"><span className={lab}>{L('Open from', 'مفتوح من')}</span><Input type="date" className="h-9" value={f.openFrom} onChange={(e) => setF({ ...f, openFrom: e.target.value })} /></label>
                  <label className="space-y-1"><span className={lab}>{L('until (empty = always)', 'لحد (فاضي = على طول)')}</span><Input type="date" className="h-9" value={f.openUntil} onChange={(e) => setF({ ...f, openUntil: e.target.value })} /></label>
                  <label className="space-y-1"><span className={lab}>{L('Suggest after it (paid course)', 'اقترح بعده (كورس مدفوع)')}</span>
                    <select className={sel} value={f.upsellLevelId} onChange={(e) => setF({ ...f, upsellLevelId: e.target.value })}><option value="">—</option>{(allLevels ?? []).filter((l) => l.id !== f.levelId).map((l) => <option key={l.id} value={l.id}>{l.subject?.name} — {l.name}</option>)}</select></label>
                </div>
                <div className="space-y-2 rounded-lg border border-amber-200 bg-white p-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-amber-900"><input type="checkbox" checked={f.giftForProspects} onChange={(e) => setF({ ...f, giftForProspects: e.target.checked })} /> {L('Also a gift for NEW families (accounts not booked yet + website visitors)', 'هدية كمان للعائلات الجديدة (حسابات لسه ماحجزتش + زوار الموقع)')}</label>
                  {f.giftForProspects && (
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="space-y-1"><span className={lab}>{L('Seats (empty = no limit)', 'عدد الأماكن (فاضي = مفتوح)')}</span><Input type="number" min={1} className="h-9 w-24" value={f.giftSeats} onChange={(e) => setF({ ...f, giftSeats: e.target.value })} /></label>
                      <label className="space-y-1"><span className={lab}>{L('Code after finishing (% off)', 'كود بعد ما يخلّص (% خصم)')}</span><Input type="number" min={0} max={100} className="h-9 w-20" value={f.giftRewardPercent} onChange={(e) => setF({ ...f, giftRewardPercent: e.target.value })} /></label>
                      <label className="space-y-1"><span className={lab}>{L('valid days', 'صالح كام يوم')}</span><Input type="number" min={1} max={60} className="h-9 w-20" value={f.giftRewardDays} onChange={(e) => setF({ ...f, giftRewardDays: e.target.value })} /></label>
                      <label className="space-y-1"><span className={lab}>{L('Placement test at the end (its link name)', 'اختبار مستوى في الآخر (اسم لينكه)')}</span><Input className="h-9 w-40" dir="ltr" value={f.giftTestSlug} onChange={(e) => setF({ ...f, giftTestSlug: e.target.value })} /></label>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          <Button disabled={!f.levelId || save.isPending} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>
        </CardContent></Card>
      )}
      {(data ?? []).map((c) => (
        <div key={c.id} className="rounded-lg border border-slate-200 p-3 text-sm">
          <p className="flex items-center justify-between gap-2 font-semibold">
            <span>{c.level}{!c.isActive ? ` · ${L('stopped', 'موقوف')}` : ''}</span>
            {onOpen ? <button type="button" className="text-xs font-semibold text-indigo-700 hover:underline" onClick={() => onOpen(c.level)}>{countOf(c.level)} {L('enrolled', 'مشترك')} ←</button> : <span className="text-xs text-slate-500">{countOf(c.level)} {L('enrolled', 'مشترك')}</span>}
          </p>
          <p className="text-slate-600">
            {c.subscriptionPrice != null && `${L('Subscription', 'اشتراك')} ${c.subscriptionPrice.toLocaleString('en-US')} / ${L(`${c.subscriptionDays} days`, arCount(c.subscriptionDays, AR_NOUN.day))}`}
            {c.subscriptionPrice != null && c.oneTimePrice != null && ' · '}
            {c.oneTimePrice != null && `${L('One-time', 'مرة واحدة')} ${c.oneTimePrice.toLocaleString('en-US')}`}
            {` · ${c.openMode === 'ALL' ? L('all open', 'مفتوحة كلها') : L('in order', 'بالترتيب')}`}
          </p>
          {/* final test S67 (11/12): a course on a level with no published curriculum has no lessons yet */}
          {c.published === false && <p className="text-xs font-semibold text-rose-700">{L('This level has no published curriculum yet: a student who joins sees no lessons. Publish it first (Learning → Curriculum).', 'منهج المستوى ده لسه مش منشور: الطالب اللي يشترك مش هيلاقي دروس. انشره الأول (التعليم ← المناهج).')}</p>}
          {c.unprotectedVideos > 0 && <p className="text-xs font-semibold text-rose-700">{L(`${c.unprotectedVideos} video(s) are not protected: a paid enrolment is refused until they are uploaded again.`, `فيه فيديوهات مش محمية (${c.unprotectedVideos}): التسجيل المدفوع مرفوض لحد ما تترفع تاني.`)}</p>}
          {/* S904–S910 (owner 12/12): lessons with a release date + move every subscriber to the newest version */}
          <button type="button" className="mt-1 text-xs font-semibold text-indigo-700 hover:underline" onClick={() => setRelease(release === c.levelId ? null : c.levelId)}>{release === c.levelId ? L('Hide lessons & updates', 'اقفل الدروس والتحديثات') : L('Lessons & updates', 'الدروس والتحديثات')}</button>
          {release === c.levelId && <ReleasePanel levelId={c.levelId} canEdit={canEdit} />}
          {c.examRequired && !c.hasExam && <p className="text-xs font-semibold text-rose-700">{L('The certificate needs a final exam and the curriculum has none yet: nobody can get it until one is added.', 'الشهادة محتاجة امتحان نهائي والمنهج لسه مفيهوش: محدش هياخدها لحد ما يتضاف.')}</p>}
          {c.giftForProspects && <GiftNumbers levelId={c.levelId} />}
          {c.openToAll && (
            <div className="mt-2 space-y-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
              <p className="flex flex-wrap items-center justify-between gap-2"><span>🎁 {L('Free, open to every student', 'مجاني ومفتوح لكل الطلاب')}{c.openUntil ? L(` · until ${formatDateL(c.openUntil)}`, ` · لحد ${formatDateL(c.openUntil)}`) : ''}{c.openMinAge || c.openMaxAge ? L(` · ages ${c.openMinAge ?? ''}–${c.openMaxAge ?? ''}`, ` · سن ${c.openMinAge ?? ''}–${c.openMaxAge ?? ''}`) : ''}</span>
                <button type="button" className="font-semibold underline" onClick={() => setReport(report === c.levelId ? null : c.levelId)}>{report === c.levelId ? L('Hide report', 'اقفل التقرير') : L('Report', 'التقرير')}</button></p>
              {report === c.levelId && rep && (
                <div className="space-y-1">
                  <p className="font-semibold">{L(`Started ${rep.started} · finished ${rep.finished} · booked the paid course ${rep.booked} (${rep.conversionPct}%)`, `بدأ ${rep.started} · خلّص ${rep.finished} · حجز الكورس المدفوع ${rep.booked} (${rep.conversionPct}%)`)}</p>
                  {rep.rows.slice(0, 50).map((r) => <p key={r.studentId} className="text-slate-700">{r.name} <span className="text-slate-500">{r.reg} · {r.branch}</span> · {r.progress?.pct ?? 0}%{r.booked ? L(' · booked', ' · حجز') : ''}</p>)}
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
