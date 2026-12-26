'use client'

/**
 * The parent's home, mobile first. Piece 1 of the rebuild (owner 9/12, mockup v2, docs/PLAN.md step 3):
 * 1) header: hello + today + «call the branch» (S590).
 * 2) «needs your answer» (S601 order; several invoices = one «pay all» row S585) — or «all good» (S584).
 *    S600 RULE: never add a new card to this page. Something the parent must do = a row here; something about one child =
 *    the child's screen (piece 2); anything else = «More». tests/parent-home-layout.test.ts holds the list of parts.
 * 3) the children (light cards, fixed order oldest first + highlight S588) → «أولادي».  4) new this week.  5) getting started.
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Thumb } from '@/components/ui/thumb'
import { AppCard } from '@/components/pwa/AppCard'
import { FirstWeekCard } from '@/components/portal/FirstWeekCard'
import { PasskeyCard } from '@/components/security/Passkey'
import { SpotlightCards, useSpotlightCardCount } from '@/components/spotlight/SpotlightView'
import { GiftCards, GuaranteeCard, ProfileGapsCard } from '@/components/portal/FamilyOffers'
import { SchoolChildrenCard } from '@/components/class-lists/SchoolChildrenCard'
import { WelcomeCards } from '@/components/register/WelcomeCards'
import { NextMonthCard } from '@/components/portal/NextMonthCard'
import { ReadyPolls, useReadyPolls } from '@/components/portal/ReadyPolls'
import { GatheringStatus, TimeVotes, useGathering } from '@/components/portal/GatheringCard'
import { SeatOffers } from '@/components/portal/SeatOffers'
import { WaitingCards } from '@/components/portal/WaitingCard'
import { useEffect, useState } from 'react'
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
import { AlertCircle, Bell, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, Megaphone, MessageCircle, Phone, Receipt, RefreshCw, Star } from 'lucide-react'
import type { Need as ParentNeed } from '@/lib/portal/parent-home-calc'
import type { KidNow } from '@/lib/portal/kid-now'
import { notify } from '@/lib/notify'
import { whatsappLink } from '@/lib/messages/render'
import { arDay } from '@/lib/dates/cairo'
import { FamilySheet, type Sheet as FamilySheetData } from '@/components/fees/FamilySheet'
import { FirstTimeTips } from '@/components/portal/FirstTimeTips'
import { loadOfflineCopy, saveOfflineCopy } from '@/lib/portal/offline-copy'
import { trackTap } from '@/lib/perf/client'

type Need = ParentNeed
interface Kid {
  id: string; firstName: string; girl?: boolean; photo: string | null; age: number | null; course: string | null; level: string | null
  month: { now: number; of: number | null } | null; cycle: { held: number; per: number; remaining: number } | null
  next: { date: string; time: string; mode: string; course: string | null } | null
  held?: boolean
  waiting: { state: string; expectedStartDate: string | null } | null
  attendancePct: number | null; stamps: number; homeworkOpen: number; needs: number; due: number | null; newStamps: number
  pause: { state: 'ASKED' | 'FROZEN' | 'STOPPED'; from: string | null; until: string | null; backAsked: boolean; started: boolean } | null
  now: KidNow | null; highlight: boolean
  absentFor: { groupId: string; date: string; time: string } | null
  /** S596: the «continuing?» answer while the month is still open (can still change) */
  renewal?: 'YES' | 'NO' | null
  week: { lessonEn: string | null; lessonAr: string | null; photo: string | null; reportId: string | null } | null
}
interface Home {
  today: string; children: Kid[]; needs: Need[]
  timeline: { studentId: string; child: string; date: string; time: string; course: string | null; group: string; mode: string; status: string; isToday: boolean }[]
  self?: boolean
  contact: { branch: string; phone: string | null; whatsapp: string | null } | null
  news: { kind: 'STAMP' | 'STAMPS' | 'REPORT' | 'ACTIVITY' | 'FAMILY'; id: string; studentId: string; child: string; at: string; en: string; ar: string; icon: string; href: string; unread?: boolean }[]
}

const NAVY = '#0B3A5B'
const day = (d: string | null | undefined, ar: boolean) => (d ? new Date(d).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' }) : '—')
const money = (n: number) => Math.round(n).toLocaleString('en-US')
const time12 = (t: string, ar: boolean) => { const [h, m] = t.split(':').map(Number); const pm = h >= 12; const hh = ((h + 11) % 12) + 1; return `${hh}:${String(m).padStart(2, '0')}${ar ? (pm ? ' م' : ' ص') : pm ? ' pm' : ' am'}` }

/** S586 (owner 9/12): the child's state now, in one short sentence. */
function nowText(n: KidNow, today: string, ar: boolean, girl = false): string {
  const g = (boy: string, her: string) => (girl ? her : boy) // the Arabic sentence follows the child (owner rule: never only «he»)
  switch (n.kind) {
    case 'PICKUP_WAITING': return L(`Session over at ${time12(n.since, ar)} — waiting for you to pick ${g('him', 'her')} up`, `الحصة خلصت ${time12(n.since, ar)} — مستنيك ${g('تستلمه', 'تستلمها')}`)
    case 'PICKED_UP': return n.by ? L(`Picked up by ${n.by} at ${time12(n.at, ar)}`, `${g('اتسلّم', 'اتسلّمت')} لـ ${n.by} الساعة ${time12(n.at, ar)}`) : L(`Left at ${time12(n.at, ar)}`, `${g('مشي', 'مشيت')} الساعة ${time12(n.at, ar)}`)
    case 'ATTENDED': return n.at ? (n.late ? L(`Arrived late at ${time12(n.at, ar)}`, `${g('وصل', 'وصلت')} متأخر${g('', 'ة')} ${time12(n.at, ar)}`) : L(`Attended — marked at ${time12(n.at, ar)}`, `${g('حضر', 'حضرت')} — اتسجّل ${time12(n.at, ar)}`)) : L('Attended today', `${g('حضر', 'حضرت')} النهارده`)
    case 'ABSENT': return n.excused ? L('Absent today (excused)', `${g('غايب', 'غايبة')} النهارده بعذر`) : L('Absent today', `${g('غاب', 'غابت')} النهارده`)
    case 'CANCELLED': return L(`Today's ${time12(n.time, ar)} session is cancelled`, `حصة النهارده ${time12(n.time, ar)} اتلغت`)
    case 'POSTPONED': return n.to ? L(`Today's session moved to ${whenLabel(n.to.date, today, ar)} ${time12(n.to.time, ar)}`, `حصة النهارده اتأجلت لـ ${whenLabel(n.to.date, today, ar)} ${time12(n.to.time, ar)}`) : L("Today's session is postponed (holiday)", 'حصة النهارده اتأجلت (إجازة)')
    case 'IN_SESSION': return L('In the session now', 'في الحصة دلوقتي')
    case 'LATER_TODAY': return L(`Session today at ${time12(n.time, ar)}`, `${g('حصته', 'حصتها')} النهارده ${time12(n.time, ar)}`)
    case 'EXCUSE_SENT': return L(`Excused from ${whenLabel(n.date, today, ar).toLowerCase()}'s session`, `${g('مستأذن', 'مستأذنة')} من حصة ${whenLabel(n.date, today, ar)}`)
    case 'HOMEWORK_DUE': {
      const who = g('عليه', 'عليها')
      return n.tomorrow ? L(`Homework due tomorrow (${n.count})`, n.count === 1 ? `${who} واجب لحد بكرة` : `${who} ${n.count} واجب لحد بكرة`) : L(`Homework due today (${n.count})`, n.count === 1 ? `${who} واجب النهارده` : `${who} ${n.count} واجب النهارده`)
    }
  }
}
const NOW_TONE = { good: 'bg-emerald-50 text-emerald-800', bad: 'bg-rose-50 text-rose-800', warn: 'bg-amber-50 text-amber-800', info: 'bg-sky-50 text-sky-800' } as const

/** S61: today's session says how long until it starts (Cairo clock), e.g. «بعد 3 ساعات» / «بعد 40 دقيقة». */
function startsIn(date: string, time: string, today: string): string | null {
  if (date !== today) return null
  const now = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Cairo' })
  const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
  const d = toMin(time) - toMin(now)
  if (d <= 0) return d > -90 ? L('now', 'دلوقتي') : null
  if (d < 60) return L(`in ${d} min`, d === 1 ? 'بعد دقيقة' : d === 2 ? 'بعد دقيقتين' : d <= 10 ? `بعد ${d} دقايق` : `بعد ${arCount(d, AR_NOUN.minute)}`)
  const h = Math.round(d / 60)
  return L(h === 1 ? 'in 1 hour' : `in ${h} hours`, h === 1 ? 'بعد ساعة' : h === 2 ? 'بعد ساعتين' : `بعد ${arCount(h, AR_NOUN.hour)}`)
}

function whenLabel(date: string, today: string, ar: boolean) {
  const d = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000)
  if (d === 0) return ar ? 'النهارده' : 'Today'
  if (d === 1) return ar ? 'بكرة' : 'Tomorrow'
  const day = dayName(new Date(`${date}T00:00:00Z`).getUTCDay())
  // S2571: on a Friday «Friday 10:00» read as today, but it was next Friday (the excuse went to 1/1) — a day a week away or more carries its date
  return d >= 6 ? `${day} ${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}` : day
}

// 7-ب: the shared bottom sheet (components/ui/bottom-sheet.tsx)
const Sheet = ({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) => <BottomSheet open title={title} onClose={onClose}>{children}</BottomSheet>

function NeedRow({ n, ar, onOpen }: { n: Need; ar: boolean; onOpen: (k: 'RENEWAL' | 'RATING' | 'PAY') => void }) {
  const base = 'flex min-h-14 items-center gap-3 rounded-2xl border p-3'
  const btn = 'ms-auto min-h-10 shrink-0 rounded-xl px-4 text-sm font-semibold'
  // S585: several invoices → one row, «pay all» opens the family sheet (every invoice + its instalments)
  if (n.kind === 'PAY_ALL') {
    return (
      <div className={`${base} ${n.late ? 'border-rose-200 bg-rose-50' : 'border-amber-200 bg-amber-50'}`} data-testid="pay-all">
        <Receipt className={`h-5 w-5 shrink-0 ${n.late ? 'text-rose-600' : 'text-amber-600'}`} aria-hidden />
        <div className="min-w-0">
          <p className={`truncate text-sm font-semibold ${n.late ? 'text-rose-800' : 'text-amber-900'}`}>{L(`Your children's fees · ${money(n.amount)} EGP`, `مصاريف ولادك · ${money(n.amount)} ج.م`)}</p>
          <p className={`truncate text-xs ${n.late ? 'text-rose-700' : 'text-amber-800'}`}>{n.parts.map((x) => `${x.child} ${money(x.amount)}`).join(' + ')}{n.late ? L(' · late', ' · فيه متأخر') : n.daysLeft === 0 ? L(' · due today', ' · آخر يوم النهارده') : ''}</p>
        </div>
        <button type="button" onClick={() => onOpen('PAY')} className={`${btn} text-white`} style={{ background: NAVY }}>{L('Pay', 'ادفع')}</button>
      </div>
    )
  }
  if (n.kind === 'INVOICE') {
    return (
      <div className={`${base} ${n.late ? 'border-rose-200 bg-rose-50' : 'border-amber-200 bg-amber-50'}`}>
        <Receipt className={`h-5 w-5 shrink-0 ${n.late ? 'text-rose-600' : 'text-amber-600'}`} aria-hidden />
        <div className="min-w-0">
          <p className={`truncate text-sm font-semibold ${n.late ? 'text-rose-800' : 'text-amber-900'}`}>{L(`${n.child}'s fees · ${money(n.amount)} EGP`, `مصاريف ${n.child} · ${money(n.amount)} ج.م`)}</p>
          <p className={`text-xs ${n.late ? 'text-rose-700' : 'text-amber-800'}`}>{n.late ? L(`${-n.daysLeft} day(s) late`, `متأخرة ${-n.daysLeft} يوم`) : n.daysLeft === 0 ? L('due today', 'آخر يوم النهارده') : L(`${n.daysLeft} day(s) left`, `باقي ${arCount(n.daysLeft, AR_NOUN.day)}`)}</p>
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

/** Piece 1 (owner 9/12, mockup v2): a light card per child — status line, then small facts (attendance, money, stamps, homework). */
/** S586 + «simpler card» (owner 9/12): where a tap on the status line goes (the card itself opens the child). */
function nowHref(n: KidNow, id: string): string {
  const child = `/dashboard/my-children?child=${id}`
  if (n.kind === 'PICKUP_WAITING' || n.kind === 'PICKED_UP') return `${child}&tab=profile&open=pickup`
  if (n.kind === 'HOMEWORK_DUE') return `${child}&tab=level`
  return `${child}&tab=sessions`
}

/** The child's card — one fixed order (owner 9/12 «أبسط»): name + next session → what is happening now → at most two
 *  badges → this week → a bottom row (will be absent · details). A child with something today is outlined, never moved. */
function KidCard({ k, today, ar, cancelled, onAbsent, onRenewal, wa }: { k: Kid; today: string; ar: boolean; cancelled: { date: string; time: string } | null; onAbsent: (k: Kid) => void; onRenewal: () => void; wa?: string | null }) {
  const router = useRouter()
  const Chevron = ar ? ChevronLeft : ChevronRight
  // the same session the line names: a child with two sessions today got the hours of the other one (14/12)
  const soon = k.now?.kind === 'LATER_TODAY' ? startsIn(today, k.now.time, today) : k.next ? startsIn(k.next.date, k.next.time, today) : null
  const att = k.attendancePct
  const pill = 'rounded-lg px-2.5 py-1 text-xs font-medium'
  const go = (e: React.SyntheticEvent, href: string) => { e.preventDefault(); e.stopPropagation(); router.push(href) }
  const key = (href: string) => (e: React.KeyboardEvent) => { if (e.key === 'Enter') go(e, href) }
  // the status line already speaks about today's session → the line under the name does not repeat it
  const todayInNow = !!k.now && ['LATER_TODAY', 'IN_SESSION', 'CANCELLED', 'POSTPONED'].includes(k.now.kind)
  const sub = todayInNow
    ? (k.course ? `${k.course}${k.level ? ` · ${k.level}` : ''}` : '')
    : k.next
      ? `${L('Next session', 'الحصة الجاية')}: ${whenLabel(k.next.date, today, ar)} ${time12(k.next.time, ar)}${soon ? ` · ${soon}` : ''}${k.next.mode === 'ONLINE' ? ` · ${L('online', 'أونلاين')}` : ''}`
      : !k.course && k.held ? L('Seat held — pay to confirm it', k.girl ? 'مكانها محجوز — ادفع علشان يتأكد' : 'مكانه محجوز — ادفع علشان يتأكد')
      : k.waiting ? L('Waiting for the group to start', k.girl ? 'مستنية الجروب يبدأ' : 'مستني الجروب يبدأ') : k.course ? L('No sessions coming', 'مفيش حصص جاية') : k.pause?.started ? '' /* U05: a frozen / stopped child is not «no group yet» — the pause line says it */ : L('No group yet', 'لسه مفيش جروب')
  // at most two badges, the most useful first (homework is not repeated when the status line already says it)
  const badges = [
    k.due != null && k.course && k.due > 0 ? <span key="due" className={`${pill} bg-amber-50 text-amber-800`}>{L(`Owes ${money(k.due)} EGP`, `${k.girl ? 'عليها' : 'عليه'} ${money(k.due)} ج.م`)}</span> : null,
    att != null ? <span key="att" className={`${pill} ${att >= 80 ? 'bg-emerald-50 text-emerald-800' : att >= 60 ? 'bg-amber-50 text-amber-800' : 'bg-rose-50 text-rose-800'}`}>{L(`Attendance ${att}%`, `حضور ${att}%`)}</span> : null,
    k.homeworkOpen > 0 && k.now?.kind !== 'HOMEWORK_DUE' ? <span key="hw" className={`${pill} bg-sky-50 text-sky-800`}>{L(`${k.homeworkOpen} homework`, k.homeworkOpen === 1 ? 'واجب واحد' : `${k.homeworkOpen} واجب`)}</span> : null,
    k.newStamps > 0 ? <span key="st" className={`${pill} bg-violet-50 text-violet-800`}>{k.newStamps === 1 ? L('New stamp', 'ختم جديد') : L(`${k.newStamps} new stamps`, `${k.newStamps} أختام جديدة`)}</span> : null,
  ].filter(Boolean).slice(0, 2)
  const weekHref = k.week?.reportId ? `/reports/session/${k.week.reportId}?student=${k.id}` : '/dashboard/week'
  return (
    <Link href={`/dashboard/my-children?child=${k.id}`} data-testid="kid-card" onClick={() => trackTap('home:kid-card')} className={`block rounded-2xl border bg-white p-3.5 transition active:scale-[0.99] ${k.highlight ? 'border-sky-300 ring-1 ring-sky-100' : 'border-slate-200'}`}>
      <div className="flex items-center gap-3">
        {k.photo
          ? <Thumb src={k.photo} size={44} alt="" className="h-11 w-11 rounded-full object-cover" />
          : <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-100 text-lg font-bold text-sky-800">{k.firstName.slice(0, 1)}</div>}
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold text-slate-900"><bdi>{k.firstName}</bdi></p>
          {/* 9/12 screenshot: the course on its own line (an English name inside the Arabic name line was cut from its start) */}
          {k.course && !todayInNow ? <p dir="auto" className="truncate text-start text-xs text-slate-500">{k.course}{k.level ? ` · ${k.level}` : ''}</p> : null}
          {sub && <p className="truncate text-xs text-slate-600">{sub}</p>}
        </div>
        {k.needs > 0 && <span className="rounded-full bg-rose-500 px-2 py-0.5 text-xs font-bold text-white" aria-label={L('things waiting', 'حاجات مستنياك')}>{k.needs}</span>}
      </div>
      {/* S586: what is happening now — a tap opens that thing (pickup, homework, sessions) */}
      {k.now && (
        <p role="link" tabIndex={0} data-testid="kid-now" onClick={(e) => go(e, nowHref(k.now!, k.id))} onKeyDown={key(nowHref(k.now, k.id))}
          className={`mt-2.5 flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium ${NOW_TONE[k.now.tone]}`}>
          <span className="min-w-0">{nowText(k.now, today, ar, k.girl)}{k.now.kind === 'LATER_TODAY' && soon ? ` · ${soon}` : ''}</span><Chevron className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden />
        </p>
      )}
      {/* a session of tomorrow was cancelled (today's is already in the line above) */}
      {cancelled && !(k.now?.kind === 'CANCELLED' && cancelled.date === today) && <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">{L(`The session ${whenLabel(cancelled.date, today, ar).toLowerCase()} at ${time12(cancelled.time, ar)} is cancelled`, `حصة ${whenLabel(cancelled.date, today, ar)} ${time12(cancelled.time, ar)} اتلغت`)}</p>}
      {/* S65: frozen / stopped / asked — and «ask to come back» */}
      {k.pause && (
        <p className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
          {k.pause.state === 'ASKED' ? L('A freeze / stop request is waiting for the branch', 'فيه طلب تجميد / إيقاف مستني رد الفرع')
            : !k.pause.started ? (k.pause.state === 'FROZEN' ? L(`Freezes at the end of the paid month${k.pause.from ? ` (${day(k.pause.from, ar)})` : ''}, back ${day(k.pause.until, ar)}`, `${k.girl ? 'هتتجمّد' : 'هيتجمّد'} آخر الشهر المدفوع${k.pause.from ? ` (${day(k.pause.from, ar)})` : ''}، والرجوع ${day(k.pause.until, ar)}`) : L('Stops at the end of the paid month', k.girl ? 'هتقف آخر الشهر المدفوع' : 'هيقف آخر الشهر المدفوع'))
            : k.pause.state === 'FROZEN' ? L(`Frozen until ${day(k.pause.until, ar)}`, `${k.girl ? 'متجمّدة' : 'متجمّد'} لحد ${day(k.pause.until, ar)}`)
            : L('Stopped — the place in the curriculum is kept', k.girl ? 'موقّفة — مكانها في المنهج محفوظ' : 'موقّف — مكانه في المنهج محفوظ')}
          {k.pause.state !== 'ASKED' && k.pause.started && (
            <span role="link" tabIndex={0} onClick={(e) => go(e, `/dashboard/requests?s=${k.id}`)} className="ms-1 inline-block min-h-6 font-semibold underline">{k.pause.backAsked ? L('· return asked', '· طلب الرجوع اتبعت') : L('· ask to come back', '· اطلب الرجوع')}</span>
          )}
        </p>
      )}
      {badges.length > 0 && <div className="mt-2.5 flex flex-wrap gap-1.5">{badges}</div>}
      {/* S587: this week — the lesson of the last report (opens the report) + a photo of the child's work */}
      {k.week && (
        <div role="link" tabIndex={0} data-testid="kid-week" onClick={(e) => go(e, weekHref)} onKeyDown={key(weekHref)} className="mt-2.5 flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2">
          {k.week.photo && <Thumb src={k.week.photo} size={36} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />}
          <p className="min-w-0 flex-1 truncate text-xs text-slate-600">
            <span className="font-semibold text-slate-800">{L('This week', 'الأسبوع ده')}: </span>
            {k.week.lessonEn ? L(`learned «${k.week.lessonEn}»`, `${k.girl ? 'اتعلّمت' : 'اتعلّم'} «${k.week.lessonAr}»`) : L(`a photo of ${k.girl ? 'her' : 'his'} work`, k.girl ? 'صورة من شغلها' : 'صورة من شغله')}
          </p>
          <Chevron className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
        </div>
      )}
      {/* S596: the answer to «continuing next month?» — can still change until the month closes */}
      {k.renewal && (
        <span role="button" tabIndex={0} data-testid="kid-renewal" onClick={(e) => { e.preventDefault(); e.stopPropagation(); trackTap('home:kid-renewal'); onRenewal() }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onRenewal() } }}
          className="mt-2 flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600">
          <span>{L('Next month: ', 'الشهر الجاي: ')}<strong className={k.renewal === 'YES' ? 'text-emerald-700' : 'text-rose-700'}>{k.renewal === 'YES' ? L('continuing', k.girl ? 'مكمّلة' : 'مكمّل') : L('not continuing', k.girl ? 'مش مكمّلة' : 'مش مكمّل')}</strong></span>
          <span className="font-semibold text-sky-700">{L('Change', 'غيّر')}</span>
        </span>
      )}
      {/* the bottom row: «will be absent» (S589) · details */}
      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
        {k.absentFor
          ? <span role="button" tabIndex={0} data-testid="kid-absent" onClick={(e) => { e.preventDefault(); e.stopPropagation(); trackTap('home:kid-absent'); onAbsent(k) }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onAbsent(k) } }}
              className="inline-flex min-h-9 items-center rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700">{L('Will be absent', k.girl ? 'هتغيب' : 'هيغيب')}</span>
          : <span />}
        {/* S660 (owner 9/12): WhatsApp the branch about THIS child — the message already says who and which course */}
        {wa && (
          <span role="link" tabIndex={0} data-testid="kid-whatsapp" aria-label={L(`WhatsApp the branch about ${k.firstName}`, `واتساب الفرع بخصوص ${k.firstName}`)}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); trackTap('home:kid-whatsapp'); window.open(wa, '_blank', 'noopener,noreferrer') }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); window.open(wa, '_blank', 'noopener,noreferrer') } }}
            className="ms-auto inline-flex min-h-9 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-700">
            <MessageCircle className="h-3.5 w-3.5" aria-hidden />{L('WhatsApp', 'واتساب')}
          </span>
        )}
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700">{L('Details', 'التفاصيل')}<Chevron className="h-3.5 w-3.5" aria-hidden /></span>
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
  const uid = session?.user?.id
  const { data: live, isLoading, error } = useQuery({
    queryKey: ['parent-home'], refetchInterval: 120_000,
    queryFn: async () => { const d = await fetchApi<Home>('/api/guardian-portal/home'); saveOfflineCopy(uid, d); return d },
  })
  // S592: the last good copy on this phone — shown at once while loading, and kept (with «last update») when offline
  const [copy, setCopy] = useState<{ at: number; data: Home } | null>(null)
  useEffect(() => { if (uid) setCopy(loadOfflineCopy<Home>(uid)) }, [uid])
  const data = live ?? copy?.data
  const offline = !live && !!copy && !!error
  // the two question cards keep their own requests (same keys = no second request); they count in «needs your answer»
  const firstWeek = useQuery({ queryKey: ['first-week-q'], queryFn: () => fetchApi<{ items: unknown[] }>('/api/guardian-portal/first-week'), staleTime: 60_000, retry: false })
  const guarantee = useQuery({ queryKey: ['guarantee-q'], queryFn: () => fetchApi<{ items: unknown[] }>('/api/guardian-portal/guarantee'), staleTime: 60_000, retry: false })
  const gathering = useGathering()
  const hasPayAll = !!data?.needs.some((n) => n.kind === 'PAY_ALL')
  const family = useQuery({ queryKey: ['my-family-invoice'], queryFn: () => fetchApi<FamilySheetData>('/api/guardian-portal/family-invoice'), staleTime: 60_000, retry: false, enabled: hasPayAll })
  // S640: the «next month» notification opens the «continuing?» sheet (?sheet=renewal), where the estimate sits
  const [sheet, setSheet] = useState<'RENEWAL' | 'RATING' | 'PAY' | null>(null)
  const [absent, setAbsent] = useState<Kid | null>(null)
  const [sending, setSending] = useState(false)
  useEffect(() => {
    // S591: a notification opens the question itself (renewal / rating)
    const q = new URLSearchParams(window.location.search).get('sheet')
    if (q === 'renewal') setSheet('RENEWAL')
    else if (q === 'rating') setSheet('RATING')
  }, [])
  const qc = useQueryClient()
  const [allNeeds, setAllNeeds] = useState(false)
  const ready = useReadyPolls()
  const spotCards = useSpotlightCardCount() // «needed from you» cards (a form to fill) count too: never «all done» above them
  const closeSheet = () => { setSheet(null); qc.invalidateQueries({ queryKey: ['parent-home'] }) }
  const hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Africa/Cairo' }))
  const hello = hour < 12 ? L('Good morning', 'صباح الخير') : L('Good evening', 'مساء الخير')
  const first = (session?.user?.name ?? '').split(' ')[0]

  if (!data && isLoading) return <Skeleton />
  if (!data) return <p className="text-sm text-rose-600">{(error as Error)?.message ?? L('Could not load', 'ماقدرناش نحمّل')}</p>

  const asks = (ready.data?.filter((p) => !p.answer).length ?? 0) + (gathering.data?.offers.length ?? 0) + (gathering.data?.votes.filter((v) => !v.answer).length ?? 0) + data.needs.length + spotCards + (firstWeek.data?.items.length ?? 0) + (guarantee.data?.items.length ?? 0)
  const wa = data.contact?.whatsapp ? whatsappLink(data.contact.whatsapp, L('Hello, ', 'أهلاً، ')) : null
  const girlOf = (id: string) => !!data.children.find((c) => c.id === id)?.girl // U01: «ليلى خدت ختم»
  const cancelledOf = (id: string) => data.timeline.find((t) => t.studentId === id && t.status === 'CANCELLED') ?? null

  return (
    <div className="mx-auto max-w-2xl space-y-4" dir={dir}>
      {/* S597: 3 small tips the first time this phone opens the home */}
      <FirstTimeTips ready={!!live && !live.self} />
      {offline && copy && (
        <p role="status" data-testid="home-offline" className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
          {L(`No internet — this is the last update (${new Date(copy.at).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })})`,
            `مفيش نت — دي آخر نسخة (${new Date(copy.at).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })})`)}
        </p>
      )}
      {/* header: hello + today + S590 «call the branch» */}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-bold text-slate-900">{hello}{first ? `${ar ? '، ' : ', '}${first}` : ''}</h1>
          <p className="text-xs text-slate-500">{ar ? arDay(new Date()) : new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' })}</p>
        </div>
        {wa && <a href={wa} target="_blank" rel="noopener noreferrer" data-testid="call-branch" onClick={() => trackTap('home:call-branch')} aria-label={L(`WhatsApp ${data.contact!.branch}`, `واتساب ${data.contact!.branch}`)} className="flex h-11 w-11 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700"><MessageCircle className="h-5 w-5" /></a>}
        {data.contact?.phone && <a href={`tel:${data.contact.phone.replace(/[^\d+]/g, '')}`} aria-label={L(`Call ${data.contact.branch}`, `كلّم ${data.contact.branch}`)} className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700"><Phone className="h-5 w-5" /></a>}
      </div>

      <BirthdayBanner />
      {data.children.map((k) => <JoinOnlineCard key={k.id} studentId={k.id} childName={k.firstName} />)}

      {/* «needs your answer» — S600: anything new that needs the parent goes HERE (a row), never a new card on the home */}
      {asks === 0 ? (
        <section data-testid="all-good" data-tip="needs" className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5">
          <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" aria-hidden />
          <div><p className="font-semibold text-emerald-800">{L('All good — nothing waiting for you', 'كله تمام، مفيش حاجة مستنياك')}</p><p className="text-xs text-emerald-700">{L('Fees are paid and every answer reached us', 'المصاريف مدفوعة وكل الردود وصلت')}</p></div>
        </section>
      ) : (
        <section data-testid="needs" data-tip="needs" className="space-y-2 rounded-2xl border border-amber-200 bg-white p-3" aria-label={L('Needs your answer', 'محتاج ردك')}>
          <p className="flex items-center gap-1.5 font-bold text-slate-900"><AlertCircle className="h-5 w-5 text-amber-500" aria-hidden />{L(`Needs your answer (${asks})`, `محتاج ردك (${asks})`)}</p>
          {/* 6-3: cards made by staff (a form to fill, an important note) + the first-week and first-session questions */}
          <SeatOffers />
          <TimeVotes />
          <ReadyPolls />
          <SpotlightCards />
          <FirstWeekCard />
          <GuaranteeCard />
          {(allNeeds ? data.needs : data.needs.slice(0, 3)).map((n) => <NeedRow key={`${n.kind}-${n.id}`} n={n} ar={ar} onOpen={(x) => { trackTap('home:need-open'); setSheet(x) }} />)}
          {/* S60: more than 3 → the first 3 and «show all» */}
          {data.needs.length > 3 && (
            <button type="button" onClick={() => setAllNeeds(!allNeeds)} className="min-h-10 w-full rounded-xl text-sm font-medium text-[#1E7FA0]">
              {allNeeds ? L('Show less', 'اعرض أقل') : L(`Show all (${data.needs.length})`, `اعرض الكل (${data.needs.length})`)}
            </button>
          )}
        </section>
      )}
      <TimeVotes answered />
      <ReadyPolls answered />

      {/* registration د5 S420: until the child's first session — when, where, what to bring */}
      <WelcomeCards />

      {!data.children.length ? <FamilyAccountCard /> : (
        <section data-tip="kids" aria-label={data.self ? L('My courses', 'كورساتي') : L('My children', 'أولادي')} className="space-y-2">
          <p className="text-sm font-semibold text-slate-700">{data.self ? L('My courses', 'كورساتي') : L('My children', 'أولادي')}{data.children.length > 1 && <span className="font-normal text-slate-400"> · {L('oldest first, always the same place', 'من الأكبر للأصغر — كل واحد في مكانه')}</span>}</p>
          {data.children.map((k) => <div key={k.id} className="space-y-2"><KidCard k={k} today={data.today} ar={ar} cancelled={cancelledOf(k.id)} onAbsent={setAbsent} onRenewal={() => setSheet('RENEWAL')} wa={data.contact?.whatsapp ? whatsappLink(data.contact.whatsapp, L(`Hello, about ${k.firstName}${k.course ? ` (${k.course}${k.level ? ' · ' + k.level : ''})` : ''}: `, `أهلاً، بخصوص ${k.firstName}${k.course ? ` (${k.course}${k.level ? ' · ' + k.level : ''})` : ''}: `)) : null} /><GatheringStatus studentId={k.id} /><WaitingCards studentId={k.id} /></div>)}
        </section>
      )}

      {data.news.length > 0 && (
        <section aria-label={L('New this week', 'جديد الأسبوع ده')}>
          <p className="mb-2 flex items-center gap-1 text-sm font-semibold text-slate-700"><Bell className="h-4 w-4" /> {L('New this week', 'جديد الأسبوع ده')}</p>
          <div className="space-y-2">
            {data.news.map((n) => (
              <Link key={`${n.kind}-${n.id}`} href={n.href} className="flex min-h-12 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 transition active:scale-[0.99]">
                <span className="text-xl" aria-hidden>{n.kind === 'REPORT' ? <ClipboardCheck className="h-5 w-5 text-[#1E7FA0]" /> : n.icon}</span>
                <p className="min-w-0 flex-1 truncate text-sm text-slate-800">{n.kind === 'STAMP' ? L(`${n.child} got the stamp «${n.en}»`, `${n.child} ${girlOf(n.studentId) ? 'خدت' : 'خد'} ختم «${n.ar}»`) : n.kind === 'STAMPS' ? L(`${n.child} got ${n.en}`, `${n.child} ${girlOf(n.studentId) ? 'خدت' : 'خد'} ${n.ar}`) : n.kind === 'ACTIVITY' ? L(`${n.child} ${n.en}`, `${n.child} ${n.ar}`) : n.kind === 'FAMILY' ? L(`${n.en} — ${n.child}`, `${n.ar} — ${n.child}`) : L(`${n.child}'s session report arrived`, `تقرير حصة ${n.child} وصل`)}</p>
                {n.unread && <span className="h-2 w-2 rounded-full bg-[#1E7FA0]" aria-label={L('new', 'جديد')} />}
                {ar ? <ChevronLeft className="h-4 w-4 text-slate-400" /> : <ChevronRight className="h-4 w-4 text-slate-400" />}
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* «getting started»: each card hides itself once done; the whole block hides when nothing is left */}
      <section data-testid="start-steps" className="hidden space-y-2 [&:has(>div>*)]:block">
        <p className="text-sm font-semibold text-slate-700">{L('Getting started', 'خطوات البداية')}</p>
        <div className="space-y-2">
          <AppCard compact />
          {/* passkey (schools part ب piece 3): «sign in next time with your fingerprint» — gone once a device is added or «later» */}
          <PasskeyCard offer />
          <ProfileGapsCard />
          <SecondParentCard />
          <SchoolChildrenCard />
          <GiftCards />
        </div>
      </section>

      {sheet === 'RENEWAL' && <Sheet title={L('Continuing next month?', 'هيكمّلوا الشهر الجاي؟')} onClose={closeSheet}><ParentRenewalsCard /><div className="mt-3"><NextMonthCard names={Object.fromEntries(data.children.map((k) => [k.id, k.firstName]))} /></div></Sheet>}
      {sheet === 'RATING' && <Sheet title={L('Rate the sessions', 'قيّم الحصص')} onClose={closeSheet}><ParentRatingsCard /></Sheet>}
      {sheet === 'PAY' && (
        <Sheet title={L('Your children\'s fees', 'مصاريف ولادك')} onClose={closeSheet}>
          {family.data ? <FamilySheet sheet={family.data} payHref={(id) => `/dashboard/fees/${id}`} /> : <div className="h-24 animate-pulse rounded-xl bg-slate-100" />}
        </Sheet>
      )}
      {/* S589 (owner 9/12): «will be absent» — the reason in one tap, sent as an excuse for the next session (normal excuse rules) */}
      {absent?.absentFor && (
        <Sheet title={L(`${absent.firstName} will be absent`, `${absent.firstName} ${absent.girl ? 'هتغيب' : 'هيغيب'}`)} onClose={() => setAbsent(null)}>
          <p className="mb-3 text-sm text-slate-600">{L(`From the session ${whenLabel(absent.absentFor.date, data.today, ar).toLowerCase()} at ${time12(absent.absentFor.time, ar)}. Why?`, `من حصة ${whenLabel(absent.absentFor.date, data.today, ar)} ${time12(absent.absentFor.time, ar)}. السبب؟`)}</p>
          <div className="grid gap-2">
            {[['Sick', absent.girl ? 'عيّانة' : 'عيّان'], ['Travelling', absent.girl ? 'مسافرة' : 'مسافر'], ['Something came up', 'ظرف طارئ']].map(([en, arr]) => (
              <button key={en} type="button" disabled={sending} data-testid="absent-reason"
                onClick={async () => {
                  const f = absent.absentFor!
                  setSending(true)
                  try {
                    await fetchApi('/api/guardian-portal/excuses', { method: 'POST', body: JSON.stringify({ studentId: absent.id, classSectionId: f.groupId, sessionDate: f.date, reason: ar ? arr : en }) })
                    notify.success(L('Sent — the branch and the instructor know', 'اتبعت — الفرع والمدرب عارفين'))
                    setAbsent(null); qc.invalidateQueries({ queryKey: ['parent-home'] })
                  } catch (e) { notify.error((e as Error).message) } finally { setSending(false) }
                }}
                className="min-h-12 rounded-xl border border-slate-200 bg-white px-4 text-start text-sm font-medium text-slate-800 active:bg-slate-50 disabled:opacity-50">{L(en, arr)}</button>
            ))}
          </div>
          <Link href={`/dashboard/my-children?child=${absent.id}&tab=sessions`} className="mt-3 block text-center text-xs text-slate-500 underline">{L('Another session or a longer reason', 'حصة تانية أو سبب أطول')}</Link>
        </Sheet>
      )}
    </div>
  )
}
