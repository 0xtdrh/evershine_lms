'use client'

/**
 * Phase 2 (owner 28/11, mockup «مزيج أ + ب»): the parent's home, mobile first.
 * 1) «محتاج ردك» — money due, continuing next month?, ratings, surveys, announcements to confirm (button on each).
 * 2) the children's cards (swipe) — course · level, next session, attendance, stamps, homework → «أولادي».
 * 3) today and tomorrow for all the children.  4) new this week (stamps, session reports).
 * Everything that used to be on «أولادي» is still reachable: money → «الفلوس», referral / profile / guide → «المزيد».
 */

import { Thumb } from '@/components/ui/thumb'
import { AppCard } from '@/components/pwa/AppCard'
import { FamilyInvoiceCard } from '@/components/portal/FamilyInvoiceCard'
import { FirstWeekCard } from '@/components/portal/FirstWeekCard'
import { SpotlightCards, useSpotlightCardCount } from '@/components/spotlight/SpotlightView'
import { GiftCards, GuaranteeCard, ProfileGapsCard } from '@/components/portal/FamilyOffers'
import { WelcomeCards } from '@/components/register/WelcomeCards'
import { useState } from 'react'
import Link from 'next/link'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, dayName, useI18n } from '@/lib/i18n/client'
import { ParentRenewalsCard } from '@/components/portal/ParentRenewalsCard'
import { ParentRatingsCard } from '@/components/portal/ParentRatingsCard'
import { JoinOnlineCard } from '@/components/online/JoinOnlineCard'
import { FamilyAccountCard } from '@/components/portal/FamilyAccountCard'
import { BirthdayBanner } from '@/components/birthdays/BirthdayBanner'
import { SecondParentCard } from '@/components/portal/SecondParentCard'
import { Bell, CalendarClock, ChevronLeft, ChevronRight, ClipboardCheck, Megaphone, Receipt, RefreshCw, Star } from 'lucide-react'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

type Need =
  | { kind: 'INVOICE'; id: string; studentId: string; child: string; amount: number; dueDate: string; late: boolean; daysLeft: number }
  | { kind: 'RENEWAL'; id: string; studentId: string; child: string; early: boolean }
  | { kind: 'RATING' | 'SURVEY'; id: string; studentId: string; child: string; count: number }
  | { kind: 'ANNOUNCEMENT'; id: string; studentId: null; child: string; title: string; titleAr: string | null }
interface Kid {
  id: string; firstName: string; photo: string | null; age: number | null; course: string | null; level: string | null
  month: { now: number; of: number | null } | null; cycle: { held: number; per: number; remaining: number } | null
  next: { date: string; time: string; mode: string; course: string | null } | null
  waiting: { state: string; expectedStartDate: string | null } | null
  attendancePct: number | null; stamps: number; homeworkOpen: number; needs: number
  pause: { state: 'ASKED' | 'FROZEN' | 'STOPPED'; from: string | null; until: string | null; backAsked: boolean; started: boolean } | null
}
interface Home {
  today: string; children: Kid[]; needs: Need[]
  timeline: { studentId: string; child: string; date: string; time: string; course: string | null; group: string; mode: string; status: string; isToday: boolean }[]
  news: { kind: 'STAMP' | 'STAMPS' | 'REPORT' | 'ACTIVITY' | 'FAMILY'; id: string; studentId: string; child: string; at: string; en: string; ar: string; icon: string; href: string; unread?: boolean }[]
}

const NAVY = '#0B3A5B'
const day = (d: string | null | undefined, ar: boolean) => (d ? new Date(d).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' }) : '—')
const money = (n: number) => Math.round(n).toLocaleString('en-US')
const time12 = (t: string, ar: boolean) => { const [h, m] = t.split(':').map(Number); const pm = h >= 12; const hh = ((h + 11) % 12) + 1; return `${hh}:${String(m).padStart(2, '0')}${ar ? (pm ? ' م' : ' ص') : pm ? ' pm' : ' am'}` }

/** S61: today's session says how long until it starts (Cairo clock), e.g. «بعد 3 ساعات» / «بعد 40 دقيقة». */
function startsIn(date: string, time: string, today: string): string | null {
  if (date !== today) return null
  const now = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Cairo' })
  const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
  const d = toMin(time) - toMin(now)
  if (d <= 0) return d > -90 ? L('now', 'دلوقتي') : null
  if (d < 60) return L(`in ${d} min`, `بعد ${d} دقيقة`)
  const h = Math.round(d / 60)
  return L(`in ${h} hour(s)`, h === 1 ? 'بعد ساعة' : h === 2 ? 'بعد ساعتين' : `بعد ${h} ساعات`)
}

function whenLabel(date: string, today: string, ar: boolean) {
  const d = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  if (d === 0) return ar ? 'النهارده' : 'Today'
  if (d === 1) return ar ? 'بكرة' : 'Tomorrow'
  return dayName(new Date(`${date}T00:00:00Z`).getUTCDay())
}

// 7-ب: the shared bottom sheet (components/ui/bottom-sheet.tsx)
const Sheet = ({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) => <BottomSheet open title={title} onClose={onClose}>{children}</BottomSheet>

function NeedRow({ n, ar, onOpen }: { n: Need; ar: boolean; onOpen: (k: 'RENEWAL' | 'RATING') => void }) {
  const base = 'flex min-h-14 items-center gap-3 rounded-2xl border p-3'
  const btn = 'ms-auto min-h-10 shrink-0 rounded-xl px-4 text-sm font-semibold'
  if (n.kind === 'INVOICE') {
    return (
      <div className={`${base} ${n.late ? 'border-rose-200 bg-rose-50' : 'border-amber-200 bg-amber-50'}`}>
        <Receipt className={`h-5 w-5 shrink-0 ${n.late ? 'text-rose-600' : 'text-amber-600'}`} aria-hidden />
        <div className="min-w-0">
          <p className={`truncate text-sm font-semibold ${n.late ? 'text-rose-800' : 'text-amber-900'}`}>{L(`${n.child}'s invoice · ${money(n.amount)} EGP`, `فاتورة ${n.child} · ${money(n.amount)} ج`)}</p>
          <p className={`text-xs ${n.late ? 'text-rose-700' : 'text-amber-800'}`}>{n.late ? L(`${-n.daysLeft} day(s) late`, `متأخرة ${-n.daysLeft} يوم`) : n.daysLeft === 0 ? L('due today', 'آخر يوم النهارده') : L(`${n.daysLeft} day(s) left`, `باقي ${n.daysLeft} يوم`)}</p>
        </div>
        <Link href={`/dashboard/fees/${n.id}`} className={`${btn} text-white`} style={{ background: NAVY }}>{L('Pay', 'ادفع')}</Link>
      </div>
    )
  }
  if (n.kind === 'RENEWAL') {
    return (
      <div className={`${base} border-slate-200 bg-white`}>
        <RefreshCw className="h-5 w-5 shrink-0 text-[#1E7FA0]" aria-hidden />
        <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{L(`Is ${n.child} continuing next month?`, `${n.child} هيكمّل الشهر الجاي؟`)}</p>{n.early && <p className="text-xs text-emerald-700">{L('Early-renewal discount', 'فيه خصم تجديد بدري')}</p>}</div>
        <button type="button" onClick={() => onOpen('RENEWAL')} className={`${btn} border border-slate-300 text-slate-800`}>{L('Answer', 'رد')}</button>
      </div>
    )
  }
  if (n.kind === 'RATING' || n.kind === 'SURVEY') {
    return (
      <div className={`${base} border-slate-200 bg-white`}>
        <Star className="h-5 w-5 shrink-0 text-amber-500" aria-hidden />
        <p className="min-w-0 truncate text-sm font-semibold text-slate-900">{n.kind === 'RATING' ? L(`Rate ${n.child}'s sessions (${n.count})`, `قيّم حصص ${n.child} (${n.count})`) : L(`A short survey about ${n.child}'s month`, `استبيان قصير عن شهر ${n.child}`)}</p>
        <button type="button" onClick={() => onOpen('RATING')} className={`${btn} border border-slate-300 text-slate-800`}>{L('Rate', 'قيّم')}</button>
      </div>
    )
  }
  return (
    <div className={`${base} border-slate-200 bg-white`}>
      <Megaphone className="h-5 w-5 shrink-0 text-[#1E7FA0]" aria-hidden />
      <p className="min-w-0 truncate text-sm font-semibold text-slate-900">{(() => { const a = n as Extract<Need, { kind: 'ANNOUNCEMENT' }>; return (ar && a.titleAr) || a.title })()}</p>
      <Link href="/dashboard/announcements" className={`${btn} border border-slate-300 text-slate-800`}>{L('Read', 'اقرا')}</Link>
    </div>
  )
}

function KidCard({ k, today, ar }: { k: Kid; today: string; ar: boolean }) {
  const router = useRouter()
  const pct = k.cycle && k.cycle.per ? Math.min(100, Math.round((k.cycle.held / k.cycle.per) * 100)) : null
  return (
    <Link href={`/dashboard/my-children?child=${k.id}`} className="block w-[82%] max-w-[300px] shrink-0 snap-start rounded-3xl p-4 text-white shadow-md transition active:scale-[0.98] sm:w-[300px]" style={{ background: NAVY }}>
      <div className="flex items-center gap-3">
        {k.photo
          // eslint-disable-next-line @next/next/no-img-element
          ? <Thumb src={k.photo} size={44} alt="" className="h-11 w-11 rounded-full border-2 border-white/40 object-cover" />
          : <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1E7FA0] text-lg font-bold">{k.firstName.slice(0, 1)}</div>}
        <div className="min-w-0">
          <p className="truncate font-bold"><bdi>{k.firstName}</bdi>{k.age ? <span className="font-normal text-white/70"> · {L(`${k.age} yrs`, arCount(k.age, AR_NOUN.year))}</span> : null}</p>
          <p className="truncate text-xs text-[#3CC4DA]">{k.course ? `${k.course}${k.level ? ` · ${k.level}` : ''}` : L('No group yet', 'لسه مفيش جروب')}</p>
        </div>
        {k.needs > 0 && <span className="ms-auto rounded-full bg-rose-500 px-2 py-0.5 text-xs font-bold">{k.needs}</span>}
      </div>
      {/* S65: frozen / stopped / asked — and «ask to come back» */}
      {k.pause && (
        <div className="mt-3 rounded-xl bg-amber-400/20 p-2 text-xs text-amber-100">
          {k.pause.state === 'ASKED' ? L('A freeze / stop request is waiting for the branch', 'فيه طلب تجميد / إيقاف مستني رد الفرع')
            : !k.pause.started ? (k.pause.state === 'FROZEN' ? L(`Freezes at the end of the paid month${k.pause.from ? ` (${day(k.pause.from, ar)})` : ''}, back ${day(k.pause.until, ar)}`, `هيتجمّد آخر الشهر المدفوع${k.pause.from ? ` (${day(k.pause.from, ar)})` : ''}، والرجوع ${day(k.pause.until, ar)}`) : L('Stops at the end of the paid month', 'هيقف آخر الشهر المدفوع'))
            : k.pause.state === 'FROZEN' ? L(`Frozen until ${day(k.pause.until, ar)}`, `متجمّد لحد ${day(k.pause.until, ar)}`)
            : L('Stopped — the place in the curriculum is kept', 'موقّف — مكانه في المنهج محفوظ')}
          {k.pause.state !== 'ASKED' && k.pause.started && (
            <span role="link" tabIndex={0} onClick={(e) => { e.preventDefault(); e.stopPropagation(); router.push(`/dashboard/requests?s=${k.id}`) }} className="ms-1 inline-block min-h-6 font-semibold underline">{k.pause.backAsked ? L('· return asked', '· طلب الرجوع اتبعت') : L('· ask to come back', '· اطلب الرجوع')}</span>
          )}
        </div>
      )}
      <p className="mt-3 text-[11px] text-[#9fd8e6]">{L('Next session', 'الحصة الجاية')}</p>
      <p className="font-semibold">{k.next ? `${whenLabel(k.next.date, today, ar)} ${time12(k.next.time, ar)}${startsIn(k.next.date, k.next.time, today) ? ` · ${startsIn(k.next.date, k.next.time, today)}` : ''}${k.next.mode === 'ONLINE' ? ` · ${L('online', 'أونلاين')}` : ''}` : k.waiting ? L('Waiting for the group to start', 'مستني الجروب يبدأ') : '—'}</p>
      {pct != null && (
        <div className="mt-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-1.5 rounded-full bg-[#3CC4DA] transition-all duration-700" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-[11px] text-[#9fd8e6]">{k.cycle!.remaining > 0 ? L(`${k.cycle!.remaining} session(s) left this month`, `فاضل ${k.cycle!.remaining} حصة في الشهر ده`) : L('Last session of the month', 'آخر حصة في الشهر')}</p>
        </div>
      )}
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[[k.attendancePct != null ? `${k.attendancePct}%` : '—', L('attendance', 'حضور')], [String(k.stamps), L('stamps', 'أختام')], [String(k.homeworkOpen), L('homework', 'واجب')]].map(([v, t]) => (
          <div key={t} className="rounded-xl bg-white/10 py-1.5"><p className="text-sm font-bold">{v}</p><p className="text-[11px] text-white/80">{t}</p></div>
        ))}
      </div>
    </Link>
  )
}

function Skeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
      <div className="h-16 animate-pulse rounded-2xl bg-slate-200" />
      <div className="flex gap-3"><div className="h-48 w-[82%] max-w-[300px] animate-pulse rounded-3xl bg-slate-200" /><div className="h-48 w-16 animate-pulse rounded-3xl bg-slate-200" /></div>
      <div className="h-28 animate-pulse rounded-2xl bg-slate-200" />
    </div>
  )
}

export default function ParentHomePage() {
  const { locale, dir } = useI18n()
  const ar = locale === 'ar'
  const { data: session } = useSession()
  const { data, isLoading, error } = useQuery({ queryKey: ['parent-home'], queryFn: () => fetchApi<Home>('/api/guardian-portal/home'), refetchInterval: 120_000 })
  const [sheet, setSheet] = useState<'RENEWAL' | 'RATING' | null>(null)
  const qc = useQueryClient()
  const [allNeeds, setAllNeeds] = useState(false)
  const spotCards = useSpotlightCardCount() // «needed from you» cards (a form to fill) count too: never «all done» above them
  const closeSheet = () => { setSheet(null); qc.invalidateQueries({ queryKey: ['parent-home'] }) }
  const hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Cairo' }))
  const hello = hour < 12 ? L('Good morning', 'صباح الخير') : L('Good evening', 'مساء الخير')
  const first = (session?.user?.name ?? '').split(' ')[0]
  const Chevron = ar ? ChevronLeft : ChevronRight

  if (isLoading) return <Skeleton />
  if (error || !data) return <p className="text-sm text-rose-600">{(error as Error)?.message ?? L('Could not load', 'ماقدرناش نحمّل')}</p>

  return (
    <div className="mx-auto max-w-2xl space-y-5" dir={dir}>
      <div>
        <p className="text-sm text-slate-500">{hello}{first ? `، ${first}` : ''}</p>
        <h1 className="text-xl font-bold text-slate-900">
          {(() => { const n = data.needs.length + spotCards; return n ? L(`${n} thing(s) need your answer`, n === 1 ? 'حاجة واحدة محتاجة ردك' : n === 2 ? 'حاجتين محتاجين ردك' : `${n} حاجات محتاجة ردك`) : L('All done — nothing waiting for you', 'كله تمام — مفيش حاجة مستنياك') })()}
        </h1>
      </div>

      <BirthdayBanner />
      {/* registration د5 S420: until the child's first session — when, where, what to bring, add to calendar */}
      <WelcomeCards />
      {data.children.map((k) => <JoinOnlineCard key={k.id} studentId={k.id} childName={k.firstName} />)}
      {/* 6-3: «needed from you» cards made by staff (a form to fill, an important note) */}
      <SpotlightCards />
      {/* 6-7: first-session guarantee + the gift course for children not learning yet */}
      <FamilyInvoiceCard />
      <GuaranteeCard />
      <FirstWeekCard />
      <GiftCards />
      <AppCard compact />
      <ProfileGapsCard />

      {data.needs.length > 0 && (
        <section className="space-y-2" aria-label={L('Needs your answer', 'محتاج ردك')}>
          {(allNeeds ? data.needs : data.needs.slice(0, 3)).map((n) => <NeedRow key={`${n.kind}-${n.id}`} n={n} ar={ar} onOpen={setSheet} />)}
          {/* S60: more than 3 → the first 3 and «show all» */}
          {data.needs.length > 3 && (
            <button type="button" onClick={() => setAllNeeds(!allNeeds)} className="min-h-10 w-full rounded-xl text-sm font-medium text-[#1E7FA0]">
              {allNeeds ? L('Show less', 'اعرض أقل') : L(`Show all (${data.needs.length})`, `اعرض الكل (${data.needs.length})`)}
            </button>
          )}
        </section>
      )}

      {!data.children.length ? <FamilyAccountCard /> : (
        <section aria-label={L('My children', 'أولادي')}>
          <div className="mb-2 flex items-center justify-between"><p className="text-sm font-semibold text-slate-700">{L('My children', 'أولادي')}</p><Link href="/dashboard/my-children" className="flex items-center text-xs text-[#1E7FA0]">{L('All details', 'كل التفاصيل')} <Chevron className="h-4 w-4" /></Link></div>
          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
            {data.children.map((k) => <KidCard key={k.id} k={k} today={data.today} ar={ar} />)}
          </div>
          {data.children.length > 1 && <p className="text-center text-[11px] text-slate-400">{L('Swipe for the other children', 'اسحب لباقي الأولاد')}</p>}
        </section>
      )}

      {data.children.length > 0 && (
        <section aria-label={L('Today and tomorrow', 'النهارده وبكرة')}>
          <p className="mb-2 flex items-center gap-1 text-sm font-semibold text-slate-700"><CalendarClock className="h-4 w-4" /> {L('Coming today and tomorrow', 'الجاي النهارده وبكرة')}</p>
          {!data.timeline.length ? <p className="rounded-2xl border border-dashed border-slate-200 p-4 text-center text-sm text-slate-500">{L('No more sessions today or tomorrow', 'مفيش حصص تانية النهارده ولا بكرة')}</p> : (
            <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {data.timeline.map((t, i) => (
                <div key={i} className={`flex items-center gap-3 p-3 ${t.status === 'CANCELLED' ? 'opacity-60' : ''}`}>
                  <div className="w-16 shrink-0 text-center"><p className="text-sm font-bold text-slate-900">{time12(t.time, ar)}</p><p className={`text-[11px] ${t.isToday ? 'font-semibold text-[#1E7FA0]' : 'text-slate-500'}`}>{t.isToday ? L('Today', 'النهارده') : L('Tomorrow', 'بكرة')}</p></div>
                  <div className="min-w-0"><p className="truncate text-sm font-medium text-slate-900">{t.child} · {t.course ?? t.group}</p><p className="text-xs text-slate-500">{t.status === 'CANCELLED' ? L('Cancelled', 'اتلغت') : t.mode === 'ONLINE' ? L('Online', 'أونلاين') : t.mode === 'RECORDED' ? L('Recorded', 'مسجّلة') : L('At the branch', 'في الفرع')}</p></div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {data.news.length > 0 && (
        <section aria-label={L('New this week', 'جديد الأسبوع ده')}>
          <p className="mb-2 flex items-center gap-1 text-sm font-semibold text-slate-700"><Bell className="h-4 w-4" /> {L('New this week', 'جديد الأسبوع ده')}</p>
          <div className="space-y-2">
            {data.news.map((n) => (
              <Link key={`${n.kind}-${n.id}`} href={n.href} className="flex min-h-12 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 transition active:scale-[0.99]">
                <span className="text-xl" aria-hidden>{n.kind === 'REPORT' ? <ClipboardCheck className="h-5 w-5 text-[#1E7FA0]" /> : n.icon}</span>
                <p className="min-w-0 flex-1 truncate text-sm text-slate-800">{n.kind === 'STAMP' ? L(`${n.child} got the stamp «${n.en}»`, `${n.child} خد ختم «${n.ar}»`) : n.kind === 'STAMPS' ? L(`${n.child} got ${n.en}`, `${n.child} خد ${n.ar}`) : n.kind === 'ACTIVITY' ? L(`${n.child} ${n.en}`, `${n.child} ${n.ar}`) : n.kind === 'FAMILY' ? L(`${n.en} — ${n.child}`, `${n.ar} — ${n.child}`) : L(`${n.child}'s session report arrived`, `تقرير حصة ${n.child} وصل`)}</p>
                {n.unread && <span className="h-2 w-2 rounded-full bg-[#1E7FA0]" aria-label={L('new', 'جديد')} />}
                <Chevron className="h-4 w-4 text-slate-400" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* X02: invite the other parent (one mother + one father follow the children) */}
      <SecondParentCard />

      {sheet === 'RENEWAL' && <Sheet title={L('Continuing next month?', 'هيكمّلوا الشهر الجاي؟')} onClose={closeSheet}><ParentRenewalsCard /></Sheet>}
      {sheet === 'RATING' && <Sheet title={L('Rate the sessions', 'قيّم الحصص')} onClose={closeSheet}><ParentRatingsCard /></Sheet>}
    </div>
  )
}
