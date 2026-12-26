'use client'

/**
 * Partners B1: the screens of the partner portal. Which ones a person gets comes from the server (`screens` on the home
 * answer = the partner's ways of working + the person's role). Every screen is mobile-first and reads only its own API.
 */
import { TimetableView } from './timetable'
import { PartnerClassAlbum } from './album'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarClock, CheckCircle2, ChevronLeft, Circle, Copy, Link2, UserPlus, Users } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { L, useI18n } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { notify } from '@/lib/notify'
import { COOP_LABELS, ROLE_LABELS, SCREEN_LABELS, SHAPE_LABELS, roleNameAr, type Coop, type PartnerRole, type Screen, type Shape } from '@/lib/partner-portal/rules'
import { bi, dayText, Empty, Failed, get, Loading, Num, pctTone, send, slotsText, STATUS_DOT, statusWord } from './bits'

type Bi = { en: string; ar: string }
export interface Home {
  partner: { name: string; kind: string }; role: PartnerRole; coops: Coop[]; screens: Screen[]; preview: boolean; demo: Coop | null; today: string
  teaching?: { groups: number; students: number; attendancePct: number | null; sessionsToday: number; needAttention: number }
  referral?: { accounts: number; bookings: number; confirmed: number }
  sponsor?: { seats: number }
  contract?: { title: string; endDate: string } | null
  /** notices from TechNova nobody here read yet (they open on the registration screen) */
  notices?: number
  week: { done: number; total: number }
}
interface P { as: string | null; go: (s: Screen) => void; home: Home }

// ── home ─────────────────────────────────────────────────────────────────────
export function HomeScreen({ as, go, home }: P) {
  const { locale } = useI18n()
  const t = home.teaching
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{L(`Hello, ${home.partner.name}`, `أهلاً، ${home.partner.name}`)}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>{L(ROLE_LABELS[home.role].en, roleNameAr(home.role, home.partner.kind))}</span>
          {home.coops.map((c) => <StatusPill key={c} tone="new">{L(COOP_LABELS[c].en, COOP_LABELS[c].ar)}</StatusPill>)}
        </p>
      </div>

      {(home.notices ?? 0) > 0 && (
        <button type="button" onClick={() => go('register')} className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-start">
          <span className="text-sm font-semibold text-amber-900">{L('News from TechNova', 'إعلان جديد من TechNova')}</span>
          <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-amber-800 tabular-nums">{home.notices}</span>
        </button>
      )}

      {home.week.total > 0 && home.week.done < home.week.total && (
        <button type="button" onClick={() => go('start')} className="flex w-full items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-3 text-start">
          <span className="text-sm font-semibold text-blue-900">{L('Your first week: finish the steps', 'أول أسبوع: كمّل الخطوات')}</span>
          <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-blue-800 tabular-nums">{home.week.done}/{home.week.total}</span>
        </button>
      )}

      {t && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Num label={L('Groups', 'الجروبات')} value={t.groups} />
            <Num label={L('Students', 'الطلاب')} value={t.students} />
            <Num label={L('Attendance (30 days)', 'الحضور (30 يوم)')} value={t.attendancePct == null ? '—' : `${t.attendancePct}%`} tone={pctTone(t.attendancePct)} />
            <Num label={L('Sessions today', 'حصص النهارده')} value={t.sessionsToday} />
          </div>
          {t.needAttention > 0 && (
            <button type="button" onClick={() => go('groups')} className="w-full rounded-2xl border border-amber-200 bg-amber-50 p-3 text-start text-sm text-amber-900">
              {L(`${t.needAttention} student(s) attend less than 60% — open the groups to see who`, `${arCount(t.needAttention, AR_NOUN.student)} حضورهم أقل من 60% — افتح الجروبات وشوف مين`)}
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-12" onClick={() => go('today')}><CalendarClock className="me-2 h-4 w-4" />{L('Today', 'النهارده')}</Button>
            <Button variant="outline" className="h-12" onClick={() => go('groups')}><Users className="me-2 h-4 w-4" />{L('Groups', 'الجروبات')}</Button>
          </div>
        </>
      )}

      {home.referral && (
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-2">
            <Num label={L('Families who came', 'عائلات جت')} value={home.referral.accounts} />
            <Num label={L('Booked', 'حجزوا')} value={home.referral.bookings} />
            <Num label={L('Confirmed', 'اتأكدوا')} value={home.referral.confirmed} tone="good" />
          </div>
          <Button className="h-12 w-full" onClick={() => go('referral')}><Link2 className="me-2 h-4 w-4" />{L('Your link', 'اللينك بتاعك')}</Button>
        </div>
      )}

      {home.sponsor && (
        <button type="button" onClick={() => go('seats')} className="w-full text-start">
          <Num label={L('Children you sponsor', 'أطفال بتدعمهم')} value={home.sponsor.seats} />
        </button>
      )}

      {home.contract && (
        <p className="rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
          {L('Contract', 'العقد')}: <b>{home.contract.title}</b> — {L('ends', 'بينتهي')} {dayText(home.contract.endDate, locale)}
        </p>
      )}
      <span className="hidden">{as}</span>
    </div>
  )
}

// ── programmes & groups ──────────────────────────────────────────────────────
interface GroupRow { id: string; name: string; place: string; programmeId: string | null; course: string | null; level: string | null; slots: { dayOfWeek: number; time: string }[]; students: number; unnamed: boolean; maxStudents: number | null; started: boolean; trainer: Bi }
interface GroupsData { programmes: { id: string; name: string; shape: Shape; coop: Coop }[]; groups: GroupRow[]; places: { id: string; name: string }[]; noClassGiven?: boolean }
interface GroupDetail { id: string; name: string; course: string | null; level: string | null; slots: { dayOfWeek: number; time: string }[]; dates: string[]; unnamedHeadcount: number | null; students: { key: number; name: string; present: number; total: number; pct: number | null; last: (string | null)[] }[]; sessions: { date: string; status: string; headcount: number | null }[] }

export function GroupsScreen({ as }: P) {
  const [open, setOpen] = useState<string | null>(null)
  const [term, setTerm] = useState(false)
  const q = useQuery({ queryKey: ['pp-groups', as], queryFn: () => get<GroupsData>('/api/partner-portal/groups', as) })
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  const { programmes, groups } = q.data
  if (open) return <GroupView as={as} id={open} back={() => setOpen(null)} />
  if (term) return <TimetableView as={as} back={() => setTerm(false)} />
  if (q.data.noClassGiven) return <Empty>{L('No class is given to you yet. Ask your school manager to choose your classes (Accounts → «Choose classes»).', 'لسه مفيش فصول متحددة ليك. اطلب من مدير المدرسة يحدد فصولك (الحسابات ← «حدّد الفصول»).')}</Empty>
  if (!groups.length) return <Empty>{L('No groups yet. They appear here once TechNova opens the first one.', 'لسه مفيش جروبات. هتظهر هنا أول ما TechNova تفتح أول جروب.')}</Empty>
  const sections = [...programmes.map((p) => ({ id: p.id as string | null, title: p.name, hint: L(SHAPE_LABELS[p.shape]?.en ?? '', SHAPE_LABELS[p.shape]?.ar ?? '') })), { id: null, title: programmes.some((p) => groups.some((g) => g.programmeId === p.id)) ? L('Other groups', 'جروبات تانية') : L('Groups', 'الجروبات'), hint: '' }]
  return (
    <div className="space-y-5">
      {/* S2408: the term's sessions in one page (print = PDF with both logos, or into the phone's calendar) */}
      <button type="button" onClick={() => setTerm(true)} className="flex w-full items-center justify-between gap-2 rounded-2xl border border-blue-200 bg-blue-50 p-3 text-start text-sm" data-testid="pp-open-timetable"><span><b className="block text-blue-900">{L('Term timetable', 'جدول الترم')}</b><span className="text-xs text-blue-800">{L('Every session until the term ends · print it or add it to your calendar', 'كل الحصص لحد آخر الترم · اطبعه أو ضيفه للتقويم')}</span></span><span aria-hidden className="text-blue-700 rtl:rotate-180">→</span></button>
      {sections.map((s) => {
        const rows = groups.filter((g) => g.programmeId === s.id)
        if (!rows.length) return null
        return (
          <section key={s.id ?? 'none'} className="space-y-2">
            <h2 className="flex items-baseline gap-2 text-sm font-bold text-slate-800">{s.title}{s.hint && <span className="text-xs font-normal text-slate-500">{s.hint}</span>}</h2>
            {rows.map((g) => (
              <button key={g.id} type="button" onClick={() => setOpen(g.id)} className="block w-full rounded-2xl border border-slate-200 bg-white p-3 text-start transition hover:border-blue-300">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900">{g.name}</p>
                    <p className="truncate text-xs text-slate-500">{[g.course, g.level, g.place].filter(Boolean).join(' · ')}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold tabular-nums text-slate-700">{g.maxStudents ? L(`${g.students}/${g.maxStudents} students`, `${g.students} من ${arCount(g.maxStudents, AR_NOUN.student)}`) : L(`${g.students} student(s)`, arCount(g.students, AR_NOUN.student))}</span>
                </div>
                <p className="mt-2 text-xs text-slate-600">{slotsText(g.slots)}</p>
                <p className="mt-1 flex items-center gap-2 text-xs text-slate-500">{bi(g.trainer)}{!g.started && <StatusPill tone="wait">{L('Not started', 'لسه مابدأش')}</StatusPill>}</p>
              </button>
            ))}
          </section>
        )
      })}
    </div>
  )
}

function GroupView({ as, id, back }: { as: string | null; id: string; back: () => void }) {
  const { locale } = useI18n()
  const q = useQuery({ queryKey: ['pp-group', as, id], queryFn: () => get<GroupDetail>(`/api/partner-portal/groups/${id}`, as) })
  return (
    <div className="space-y-3">
      <button type="button" onClick={back} className="flex items-center gap-1 text-sm font-semibold text-blue-700"><ChevronLeft className="h-4 w-4 rtl:rotate-180" />{L('All groups', 'كل الجروبات')}</button>
      {q.isLoading ? <Loading /> : q.error || !q.data ? <Failed error={q.error} /> : (
        <>
          <div>
            <h2 className="text-lg font-bold text-slate-900">{q.data.name}</h2>
            <p className="text-xs text-slate-500">{[q.data.course, q.data.level].filter(Boolean).join(' · ')} — {slotsText(q.data.slots)}</p>
          </div>
          {!q.data.students.length ? (
            <Empty>{q.data.unnamedHeadcount ? L(`${q.data.unnamedHeadcount} students, counted without names`, `${arCount(q.data.unnamedHeadcount, AR_NOUN.student)}، بالعدد من غير أسماء`) : L('No students in this group yet', 'لسه مفيش طلاب في الجروب ده')}</Empty>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-xs text-slate-500">
                <span>{L('Student', 'الطالب')}</span>
                <span>{q.data.dates.length ? L(`Last ${q.data.dates.length} sessions (newest first)`, q.data.dates.length === 1 ? 'آخر حصة' : `آخر ${arCount(q.data.dates.length, AR_NOUN.session)} (الأحدث الأول)`) : L('No attendance yet', 'لسه مفيش حضور')}</span>
              </div>
              <ul className="divide-y divide-slate-100">
                {q.data.students.map((s) => (
                  <li key={s.key} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{s.name}</p>
                      <p className="text-xs text-slate-500">{s.total ? L(`${s.present} of ${s.total} sessions`, `${s.present} من ${arCount(s.total, AR_NOUN.session)}`) : L('No record yet', 'لسه مفيش تسجيل')}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="flex gap-1">{s.last.map((st, i) => <span key={i} title={`${dayText(q.data!.dates[i], locale)}: ${statusWord(st)}`} className={`h-2.5 w-2.5 rounded-full ${st ? STATUS_DOT[st] ?? 'bg-slate-300' : 'bg-slate-200'}`} />)}</span>
                      {s.pct != null && <StatusPill tone={pctTone(s.pct) ?? 'neutral'}>{s.pct}%</StatusPill>}
                    </div>
                  </li>
                ))}
              </ul>
              <p className="flex flex-wrap gap-3 border-t border-slate-100 px-3 py-2 text-[11px] text-slate-500">
                {(['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'] as const).map((k) => <span key={k} className="flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${STATUS_DOT[k]}`} />{statusWord(k)}</span>)}
              </p>
            </div>
          )}
          <PartnerClassAlbum as={as} groupId={id} />
        </>
      )}
    </div>
  )
}

// ── today ────────────────────────────────────────────────────────────────────
interface TodayData { today: string; sessions: { groupId: string; group: string; place: string; time: string; state: 'SCHEDULED' | 'RECORDED' | 'CANCELLED'; present: number | null; expected: number; trainer: Bi; canRecord: boolean; arrivedAt?: string | null; said?: 'OK' | 'DISPUTE' | null; canMark?: boolean }[] }
export function TodayScreen({ as }: P) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const [rec, setRec] = useState<{ groupId: string; group: string; n: string } | null>(null)
  const q = useQuery({ queryKey: ['pp-today', as], queryFn: () => get<TodayData>('/api/partner-portal/today', as), refetchInterval: 30_000 })
  const save = useMutation({
    mutationFn: () => send('/api/partner-portal/today', as, 'POST', { groupId: rec!.groupId, headcount: rec!.n === '' ? null : Number(rec!.n) }),
    onSuccess: () => { notify.success(L('Recorded', 'اتسجّلت')); setRec(null); qc.invalidateQueries({ queryKey: ['pp-today'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const [dispute, setDispute] = useState<{ groupId: string; note: string } | null>(null)
  const mark = useMutation({
    mutationFn: (b: { groupId: string; ok: boolean; note?: string }) => send('/api/partner-portal/ops', as, 'POST', { action: 'mark', ...b }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setDispute(null); qc.invalidateQueries({ queryKey: ['pp-today'] }) },
    onError: (e: Error) => notify.error(e.message.includes(' · ') ? L(e.message.split(' · ')[0], e.message.split(' · ')[1]) : e.message),
  })
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold text-slate-900">{L('Today', 'النهارده')} <span className="text-sm font-normal text-slate-500">{dayText(q.data.today, locale)}</span></h2>
      {!q.data.sessions.length ? <Empty>{L('No sessions today', 'مفيش حصص النهارده')}</Empty> : q.data.sessions.map((s, i) => (
        <div key={`${s.groupId}-${i}`} className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-lg font-bold tabular-nums text-slate-900">{s.time}</p>
              <p className="truncate text-sm font-semibold text-slate-800">{s.group}</p>
              <p className="truncate text-xs text-slate-500">{[bi(s.trainer), s.place].filter(Boolean).join(' · ')}</p>
            </div>
            <StatusPill tone={s.state === 'RECORDED' ? 'good' : s.state === 'CANCELLED' ? 'bad' : 'wait'}>
              {s.state === 'RECORDED' ? L('Attendance recorded', 'الحضور اتسجّل') : s.state === 'CANCELLED' ? L('Cancelled', 'اتلغت') : L('Scheduled', 'في الميعاد')}
            </StatusPill>
          </div>
          {s.state === 'RECORDED' && s.present != null && <p className="mt-2 text-sm text-slate-700">{L(`${s.present} of ${s.expected} came`, `حضر ${s.present} من ${s.expected}`)}</p>}
          {s.arrivedAt && <p className="mt-1 text-xs font-semibold text-emerald-700">{L(`The instructor arrived at ${s.arrivedAt}`, `المدرب وصل الساعة ${s.arrivedAt}`)}</p>}
          {s.said === 'OK' && <p className="mt-1 text-xs text-slate-500">{L('You confirmed it happened', 'أكّدت إن الحصة اتعملت')}</p>}
          {s.said === 'DISPUTE' && <p className="mt-1 text-xs text-rose-700">{L('You told us something is not right — we will get back to you', 'بلّغتنا إن فيه حاجة مش مظبوطة — هنرجعلك')}</p>}
          {s.canMark && dispute?.groupId !== s.groupId && (
            <div className="mt-3 flex gap-2">
              <Button variant="outline" className="h-10 flex-1" disabled={mark.isPending} onClick={() => mark.mutate({ groupId: s.groupId, ok: true })}>{L('Yes, it happened', 'تمام، الحصة اتعملت')}</Button>
              <Button variant="ghost" className="h-10 text-rose-600" onClick={() => setDispute({ groupId: s.groupId, note: '' })}>{L('Not right', 'مش مظبوط')}</Button>
            </div>
          )}
          {dispute?.groupId === s.groupId && (
            <div className="mt-3 space-y-2">
              <Input value={dispute.note} onChange={(e) => setDispute({ groupId: s.groupId, note: e.target.value })} maxLength={500} placeholder={L('What is not right?', 'إيه اللي مش مظبوط؟')} className="h-11" />
              <div className="flex gap-2">
                <Button className="h-10 flex-1" disabled={mark.isPending || dispute.note.trim().length < 5} onClick={() => mark.mutate({ groupId: s.groupId, ok: false, note: dispute.note })}>{L('Send', 'ابعت')}</Button>
                <Button variant="outline" className="h-10" onClick={() => setDispute(null)}>{L('Cancel', 'إلغاء')}</Button>
              </div>
            </div>
          )}
          {s.canRecord && <Button className="mt-3 h-11 w-full" onClick={() => setRec({ groupId: s.groupId, group: s.group, n: '' })}>{L('The session happened', 'الحصة اتعملت')}</Button>}
        </div>
      ))}
      <p className="text-center text-[11px] text-slate-400">{L('Updates by itself every 30 seconds', 'بتتحدّث لوحدها كل 30 ثانية')}</p>
      <Dialog open={!!rec} onOpenChange={(o) => !o && setRec(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{L('Record today’s session', 'سجّل حصة النهارده')}</DialogTitle></DialogHeader>
          <p className="text-sm text-slate-600">{rec?.group}</p>
          <label className="block space-y-1 text-sm"><span>{L('How many came? (optional)', 'حضر كام؟ (اختياري)')}</span>
            <Input type="number" inputMode="numeric" min={0} max={500} value={rec?.n ?? ''} onChange={(e) => setRec(rec && { ...rec, n: e.target.value })} /></label>
          <Button className="h-11" disabled={save.isPending} onClick={() => save.mutate()}>{L('Record', 'سجّل')}</Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ── referral ─────────────────────────────────────────────────────────────────
interface ReferralData { code: string | null; path: string | null; stats: { accounts: number; bookings: number; confirmed: number }; months: { ym: string; n: number }[] }
export function ReferralScreen({ as }: P) {
  const q = useQuery({ queryKey: ['pp-referral', as], queryFn: () => get<ReferralData>('/api/partner-portal/referral', as) })
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  const d = q.data
  const url = d.path && typeof window !== 'undefined' ? `${window.location.origin}${d.path}` : ''
  const max = Math.max(1, ...d.months.map((m) => m.n))
  const copy = async () => { try { await navigator.clipboard.writeText(url); notify.success(L('Copied', 'اتنسخ')) } catch { notify.error(L('Copy it by hand', 'انسخه بإيدك')) } }
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold text-slate-900">{L('Your link', 'اللينك بتاعك')}</h2>
      {url ? (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <p className="break-all text-sm font-semibold text-blue-800" dir="ltr">{url}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-11" onClick={copy}><Copy className="me-2 h-4 w-4" />{L('Copy', 'انسخ')}</Button>
            <a className="inline-flex h-11 items-center justify-center rounded-md bg-emerald-600 px-3 text-sm font-semibold text-white" target="_blank" rel="noreferrer"
              href={`https://wa.me/?text=${encodeURIComponent(L(`Register your child at TechNova: ${url}`, `سجّل ابنك في TechNova من اللينك ده: ${url}`))}`}>{L('Share on WhatsApp', 'شارك على واتساب')}</a>
          </div>
          <p className="text-xs text-slate-500">{L('Every family that registers from this link is counted for you.', 'أي عيلة تسجّل من اللينك ده بتتحسب ليك.')}</p>
        </div>
      ) : <Empty>{L('No link yet — ask TechNova', 'لسه مفيش لينك — اسأل TechNova')}</Empty>}
      <div className="grid grid-cols-3 gap-2">
        <Num label={L('Families who came', 'عائلات جت')} value={d.stats.accounts} />
        <Num label={L('Booked', 'حجزوا')} value={d.stats.bookings} />
        <Num label={L('Confirmed', 'اتأكدوا')} value={d.stats.confirmed} tone="good" />
      </div>
      {d.months.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <p className="mb-2 text-xs text-slate-500">{L('Families per month', 'العائلات كل شهر')}</p>
          <ul className="space-y-1.5">{d.months.map((m) => (
            <li key={m.ym} className="flex items-center gap-2 text-xs"><span className="w-16 shrink-0 tabular-nums text-slate-600">{m.ym}</span>
              <span className="h-3 rounded-full bg-blue-500" style={{ width: `${Math.max(6, (m.n / max) * 100)}%` }} /><span className="tabular-nums font-semibold text-slate-800">{m.n}</span></li>
          ))}</ul>
        </div>
      )}
      <p className="text-xs text-slate-500">{L('The commission follows your agreement with TechNova.', 'العمولة حسب الاتفاق بينك وبين TechNova.')}</p>
    </div>
  )
}

// ── sponsored seats ──────────────────────────────────────────────────────────
interface SeatsData { rows: { key: number; name: string; course: string | null; level: string | null; learning: boolean; active: boolean; from: string; to: string | null; pct: number | null }[]; numbers: { seats: number; learning: number; attendancePct: number | null } }
export function SeatsScreen({ as }: P) {
  const q = useQuery({ queryKey: ['pp-seats', as], queryFn: () => get<SeatsData>('/api/partner-portal/seats', as) })
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  const d = q.data
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold text-slate-900">{L('Children you sponsor', 'الأطفال اللي بتدعمهم')}</h2>
      <div className="grid grid-cols-3 gap-2">
        <Num label={L('Seats', 'المقاعد')} value={d.numbers.seats} />
        <Num label={L('Learning now', 'بيتعلموا دلوقتي')} value={d.numbers.learning} tone="good" />
        <Num label={L('Attendance', 'الحضور')} value={d.numbers.attendancePct == null ? '—' : `${d.numbers.attendancePct}%`} tone={pctTone(d.numbers.attendancePct)} />
      </div>
      {!d.rows.length ? <Empty>{L('No sponsored children yet', 'لسه مفيش أطفال مدعومين')}</Empty> : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {d.rows.map((r) => (
            <li key={r.key} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{r.name}</p>
                <p className="truncate text-xs text-slate-500">{r.learning ? [r.course, r.level].filter(Boolean).join(' · ') : L('Not in a group yet', 'لسه مش في جروب')}</p>
              </div>
              {!r.active ? <StatusPill tone="off">{L('Ended', 'انتهى')}</StatusPill> : r.pct != null ? <StatusPill tone={pctTone(r.pct) ?? 'neutral'}>{r.pct}%</StatusPill> : <StatusPill tone="wait">{L('New', 'جديد')}</StatusPill>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── people (the manager) ─────────────────────────────────────────────────────
interface Person { id: string; name: string; email: string | null; phone: string | null; role: PartnerRole; isActive: boolean; lastSeenAt: string | null; linkWaiting: boolean; groups?: { id: string; name: string }[]; places?: { id: string; name: string }[] }
export function PeopleScreen({ as, home }: P) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const [form, setForm] = useState<{ name: string; phone: string; role: PartnerRole } | null>(null)
  const [link, setLink] = useState<string | null>(null)
  const [pick, setPick] = useState<{ id: string; name: string; ids: string[] } | null>(null) // schools part ج: a viewer's classes
  const q = useQuery({ queryKey: ['pp-people', as], queryFn: () => get<Person[]>('/api/partner-portal/people', as) })
  const classes = useQuery({ queryKey: ['pp-groups', as], queryFn: () => get<GroupsData>('/api/partner-portal/groups', as), enabled: !!pick })
  const done = () => qc.invalidateQueries({ queryKey: ['pp-people'] })
  const add = useMutation({
    mutationFn: () => send<{ path: string }>('/api/partner-portal/people', as, 'POST', form),
    onSuccess: (r) => { setForm(null); setLink(`${window.location.origin}${r.path}`); done() },
    onError: (e: Error) => notify.error(e.message),
  })
  const change = useMutation({
    mutationFn: (v: { id: string; patch: Record<string, unknown> }) => send<{ path?: string }>(`/api/partner-portal/people/${v.id}`, as, 'PATCH', v.patch),
    onSuccess: (r) => { if (r?.path) setLink(`${window.location.origin}${r.path}`); else notify.success(L('Saved', 'اتحفظ')); setPick(null); done() },
    onError: (e: Error) => notify.error(e.message),
  })
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  const ro = home.preview
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">{L('Accounts', 'الحسابات')}</h2>
        {!ro && <Button className="h-10" onClick={() => setForm({ name: '', phone: '', role: 'COORDINATOR' })}><UserPlus className="me-2 h-4 w-4" />{L('Add', 'ضيف')}</Button>}
      </div>
      <ul className="space-y-2">
        {q.data.map((p) => (
          <li key={p.id} className="rounded-2xl border border-slate-200 bg-white p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-semibold text-slate-900">{p.name}</p>
                <p className="truncate text-xs text-slate-500" dir="ltr">{p.phone ?? p.email}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <StatusPill tone={p.role === 'MANAGER' ? 'new' : 'neutral'}>{L(ROLE_LABELS[p.role].en, roleNameAr(p.role, home.partner.kind))}</StatusPill>
                {!p.isActive ? <StatusPill tone="off">{L('Switched off', 'مقفول')}</StatusPill> : p.linkWaiting ? <StatusPill tone="wait">{L('Has not chosen a password', 'لسه ماختارش باسورد')}</StatusPill> : null}
              </div>
            </div>
            <p className="mt-1 text-xs text-slate-500">{p.lastSeenAt ? L(`Last opened ${dayText(cairoToday(new Date(p.lastSeenAt)), locale)}`, `آخر مرة فتح ${dayText(cairoToday(new Date(p.lastSeenAt)), locale)}`) : L('Never opened the portal', 'مافتحش البوابة لسه')}</p>
            {/* S2422: a person of one branch (set by TechNova) */}
            {!!p.places?.length && <p className="mt-1 text-xs text-slate-600">{L('Branch: ', 'الفرع: ')}<b>{p.places.map((x) => x.name).join('، ')}</b></p>}
            {p.role === 'VIEWER' && (
              <p className="mt-1 text-xs text-slate-600">
                {L('Classes: ', 'الفصول: ')}<b>{p.groups?.length ? p.groups.map((g) => g.name).join('، ') : L('no class yet', 'ولا فصل لسه')}</b>
              </p>
            )}
            {!ro && p.role !== 'MANAGER' && (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" disabled={change.isPending} onClick={() => change.mutate({ id: p.id, patch: { isActive: !p.isActive } })}>{p.isActive ? L('Switch off', 'اقفل الحساب') : L('Switch on', 'افتح الحساب')}</Button>
                <Button size="sm" variant="outline" disabled={change.isPending} onClick={() => change.mutate({ id: p.id, patch: { role: p.role === 'VIEWER' ? 'COORDINATOR' : 'VIEWER' } })}>{p.role === 'VIEWER' ? L('Make coordinator', 'خلّيه منسق') : L('Make viewer', 'خلّيه متابع')}</Button>
                <Button size="sm" variant="outline" disabled={change.isPending} onClick={() => change.mutate({ id: p.id, patch: { newLink: true } })}>{L('New password link', 'لينك باسورد جديد')}</Button>
                {p.role === 'VIEWER' && <Button size="sm" variant="outline" onClick={() => setPick({ id: p.id, name: p.name, ids: (p.groups ?? []).map((g) => g.id) })}>{L('Choose classes', 'حدّد الفصول')}</Button>}
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">{L('A manager account is added or changed by TechNova.', 'حساب المدير بتضيفه أو بتغيّره TechNova.')}</p>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{L('Add an account', 'ضيف حساب')}</DialogTitle></DialogHeader>
          {form && (
            <div className="space-y-3">
              <label className="block space-y-1 text-sm"><span>{L('Name', 'الاسم')}</span><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label className="block space-y-1 text-sm"><span>{L('Mobile (signs in with it)', 'الموبايل (هيدخل بيه)')}</span><Input dir="ltr" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></label>
              <div className="grid grid-cols-2 gap-2">
                {(['COORDINATOR', 'VIEWER'] as const).map((r) => (
                  <button key={r} type="button" onClick={() => setForm({ ...form, role: r })} className={`rounded-xl border p-2.5 text-start text-sm ${form.role === r ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white'}`}>
                    <b className="block">{L(ROLE_LABELS[r].en, roleNameAr(r, home.partner.kind))}</b><span className="text-xs text-slate-500">{L(r === 'COORDINATOR' ? 'Daily work, no money' : 'Reads only', ROLE_LABELS[r].hintAr)}</span>
                  </button>
                ))}
              </div>
              <Button className="h-11 w-full" disabled={add.isPending} onClick={() => add.mutate()}>{L('Add', 'ضيف')}</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={!!pick} onOpenChange={(o) => !o && setPick(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{L(`Classes ${pick?.name ?? ''} sees`, `الفصول اللي ${pick?.name ?? ''} يشوفها`)}</DialogTitle></DialogHeader>
          <p className="text-sm text-slate-600">{L('The follower sees only the classes ticked here (one, several or all). Nothing ticked = no class. A class opened later must be ticked too.', 'المتابع بيشوف الفصول المعلّم عليها هنا بس (فصل أو أكتر أو كلهم). لو مفيش ولا واحد معلّم = مش هيشوف ولا فصل. الفصل الجديد اللي يتفتح بعدين لازم يتعلّم عليه.')}</p>
          {classes.isLoading ? <Loading /> : (<>
            {/* owner 17/12 (S1110): one tap for every class */}
            {(classes.data?.groups ?? []).length > 1 && (() => {
              const all = (classes.data?.groups ?? []).map((g) => g.id)
              const every = !!pick && all.every((id) => pick.ids.includes(id))
              return (
                <button type="button" onClick={() => pick && setPick({ ...pick, ids: every ? [] : all })} className="self-start text-sm font-semibold text-blue-700 underline">
                  {every ? L('Clear all', 'شيل الكل') : L(`Choose all (${all.length})`, `اختار الكل (${all.length})`)}
                </button>
              )
            })()}
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {(classes.data?.groups ?? []).map((g) => {
                const on = !!pick?.ids.includes(g.id)
                return (
                  <button key={g.id} type="button" aria-pressed={on} onClick={() => pick && setPick({ ...pick, ids: on ? pick.ids.filter((x) => x !== g.id) : [...pick.ids, g.id] })}
                    className={`flex min-h-11 w-full items-center gap-2 rounded-xl border px-3 text-start text-sm ${on ? 'border-blue-500 bg-blue-50 font-semibold' : 'border-slate-200 bg-white'}`}>
                    <span className={`grid h-5 w-5 place-items-center rounded border ${on ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300'}`}>{on && '✓'}</span>
                    <span className="min-w-0 flex-1 truncate">{g.name}</span>{/* S1110: how many students, when classes grow */}<span className="shrink-0 rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{L(`${g.students} students`, arCount(g.students, AR_NOUN.student))}</span>{g.place && <span className="text-xs text-slate-500">{g.place}</span>}
                  </button>
                )
              })}
            </div>
          </>)}
          <Button className="h-11 w-full" disabled={change.isPending || !pick} onClick={() => pick && change.mutate({ id: pick.id, patch: { groups: pick.ids } })}>{L('Save', 'احفظ')}</Button>
        </DialogContent>
      </Dialog>
      <Dialog open={!!link} onOpenChange={(o) => !o && setLink(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{L('Send this link to the person', 'ابعت اللينك ده للشخص')}</DialogTitle></DialogHeader>
          <p className="text-sm text-slate-600">{L('They open it once and choose their own password. It works for 7 days.', 'بيفتحه مرة واحدة ويختار الباسورد بنفسه. شغّال 7 أيام.')}</p>
          <p className="break-all rounded-xl bg-slate-100 p-2 text-xs" dir="ltr">{link}</p>
          <Button className="h-11" onClick={async () => { try { await navigator.clipboard.writeText(link ?? ''); notify.success(L('Copied', 'اتنسخ')) } catch { /* shown above */ } }}><Copy className="me-2 h-4 w-4" />{L('Copy', 'انسخ')}</Button>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ── S793: first week ─────────────────────────────────────────────────────────
interface WeekData { steps: { key: string; ar: string; en: string; screen: Screen; done: boolean; auto?: string }[] }
export function WeekScreen({ as, go, home }: P) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['pp-week', as], queryFn: () => get<WeekData>('/api/partner-portal/week', as) })
  const tick = useMutation({
    mutationFn: (key: string) => send<WeekData>('/api/partner-portal/week', as, 'POST', { key }),
    onSuccess: (d) => { qc.setQueryData(['pp-week', as], d); qc.invalidateQueries({ queryKey: ['pp-home'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  const steps = q.data.steps
  const n = steps.filter((s) => s.done).length
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-lg font-bold text-slate-900">{L('Your first week', 'أول أسبوع ليك')}</h2>
        <p className="text-sm text-slate-600">{n === steps.length ? L('All done — you know the portal now.', 'خلصت كله — إنت عارف البوابة دلوقتي.') : L(`${n} of ${steps.length} steps done`, `خلصت ${n} من ${steps.length} خطوات`)}</p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${steps.length ? (n / steps.length) * 100 : 0}%` }} /></div>
      </div>
      <ol className="space-y-2">
        {steps.map((s, i) => (
          <li key={s.key} className={`flex items-start gap-3 rounded-2xl border p-3 ${s.done ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
            {s.done ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" /> : <Circle className="mt-0.5 h-5 w-5 shrink-0 text-slate-300" />}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">{i + 1}. {L(s.en, s.ar)}</p>
              {!s.done && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => go(s.screen)}>{L(`Open «${SCREEN_LABELS[s.screen].en}»`, `افتح «${SCREEN_LABELS[s.screen].ar}»`)}</Button>
                  {!home.preview && <Button size="sm" variant="outline" disabled={tick.isPending} onClick={() => tick.mutate(s.key)}>{L('Done', 'خلصتها')}</Button>}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
