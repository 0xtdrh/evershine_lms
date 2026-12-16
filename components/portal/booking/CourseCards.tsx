'use client'

/** The courses of one child (owner 13/12): the one that suits most is big, the rest are short lines; tap = the course page. */
import { Blocks, Lock, PlayCircle } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { ageText } from '@/lib/site/courses'
import { BADGE_TEXT } from '@/lib/site/course-page'
import type { CourseCard } from './types'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'

/** S1001: what the family-courses API adds to a course the child learns now */
type NextWish = { studentId: string; group: string; nextLevel: string | null; asked: boolean } | null | undefined

function NextLevelWish({ n }: { n: NonNullable<NextWish> }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  if (n.asked) return <p data-testid="next-level-asked" className="px-2 pt-1 text-xs font-semibold text-emerald-700">{L(`✓ You asked for ${n.nextLevel ?? 'the next level'}`, `✓ طلبتوا ${n.nextLevel ?? 'المستوى الجاي'}`)}</p>
  return (
    <button type="button" data-testid="next-level-wish" disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          await fetchApi(`/api/students/${n.studentId}/next-level`, { method: 'POST', body: JSON.stringify({ group: n.group }) })
          notify.success(L('Done. The branch will tell you the next group', 'تمام. الفرع هيبلغكم بالجروب الجاي'))
          await qc.invalidateQueries({ queryKey: ['family-courses'] })
        } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
      }}
      className="mt-1 min-h-11 w-full rounded-xl border border-blue-200 bg-blue-50 px-3 text-sm font-semibold text-blue-800 disabled:opacity-50">
      {L(`I want the next level (${n.nextLevel})`, `عايز المستوى الجاي (${n.nextLevel})`)}
    </button>
  )
}

export function CoursePicture({ c, className }: { c: Pick<CourseCard, 'imageUrl' | 'color'>; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return c.imageUrl ? <img src={c.imageUrl} alt="" loading="lazy" className={`${className} object-cover`} />
    : <span className={`${className} flex items-center justify-center text-white`} style={{ backgroundColor: c.color || '#1d4ed8' }}><Blocks className="h-1/2 max-h-16 w-1/2" aria-hidden /></span>
}

/** W01 (owner 15/12): each way of the course + where it stands (a group / the waiting list / soon), with the branch names */
type WayState = 'OPEN' | 'WAITING' | 'SOON'
type Ways = { branch: { place: string; state: WayState }[] | WayState | null; online: WayState | null; recorded: WayState | null } | null | undefined
const STATE: Record<WayState, [string, string, string]> = {
  OPEN: ['a group is open', 'فيه جروب', 'text-emerald-700'],
  WAITING: ['waiting list', 'قايمة انتظار', 'text-amber-700'],
  SOON: ['soon', 'قريبًا', 'text-slate-500'],
}
const st = (s: WayState) => <span className={STATE[s][2]}>{L(STATE[s][0], STATE[s][1])}</span>
export function WaysLine({ w }: { w: Ways }) {
  if (!w) return null
  const parts: React.ReactNode[] = []
  if (w.branch) parts.push(<span key="b">🏫 {L('At a branch', 'في الفرع')}{Array.isArray(w.branch)
    ? <> ({w.branch.map((p, i) => <span key={p.place}>{i ? L(', ', '، ') : ''}{p.place}: {st(p.state)}</span>)})</>
    : <>: {st(w.branch)}</>}</span>)
  if (w.online) parts.push(<span key="o">💻 {L('Live online', 'لايف أونلاين')}: {st(w.online)}</span>)
  if (w.recorded) parts.push(<span key="r">🎬 {L('Recorded', 'مسجّل')}: {st(w.recorded === 'OPEN' ? 'OPEN' : 'SOON')}</span>)
  if (!parts.length) return null
  return <span data-testid="course-ways" className="mt-0.5 flex flex-col gap-0.5 text-xs text-slate-700">{parts}</span>
}
const waysOfCard = (c: CourseCard) => (c as CourseCard & { ways?: Ways }).ways

export const waysOf = (c: Pick<CourseCard, 'modes'>) => [c.modes.branch && L('At a branch', 'في الفرع'), c.modes.online && L('Live online', 'لايف أونلاين'), c.modes.recorded && L('Recorded', 'مسجّل')].filter(Boolean) as string[]

export function CourseCards({ courses, best, name, onOpen }: { courses: CourseCard[]; best: string | null; name: string; onOpen: (slug: string) => void }) {
  const ar = useI18n().locale === 'ar'
  const t = (x: { en: string; ar: string }) => (ar ? x.ar : x.en)
  const big = courses.find((c) => c.slug === best && c.fit !== 'ENROLLED') ?? courses.find((c) => c.bookable && (c.minAge != null || c.maxAge != null)) ?? null
  const rest = courses.filter((c) => c !== big)
  const badge = (c: CourseCard) => c.badge !== 'NONE' && <span className="rounded-full bg-yellow-300 px-3 py-1 text-xs font-bold text-slate-900">{t(BADGE_TEXT[c.badge])}</span>
  return (
    <div className="space-y-4">
      {big && (
        <button type="button" data-testid="course-best" onClick={() => onOpen(big.slug)} className="block w-full overflow-hidden rounded-3xl border-2 border-indigo-200 bg-white text-start shadow-sm hover:border-indigo-400">
          <span className="relative block">
            <CoursePicture c={big} className="aspect-video w-full" />
            <span className="absolute inset-x-3 top-3 flex justify-between gap-2">{badge(big)}
              {big.photos + big.videos > 1 && <span className="ms-auto inline-flex items-center gap-1 rounded-full bg-slate-900/75 px-3 py-1 text-xs font-semibold text-white"><PlayCircle className="h-3.5 w-3.5" aria-hidden />{[big.photos && L(`${big.photos} photos`, arCount(big.photos, AR_NOUN.photo)), big.videos && L(`${big.videos} videos`, arCount(big.videos, AR_NOUN.video))].filter(Boolean).join(' · ')}</span>}</span>
          </span>
          <span className="block space-y-2 p-4">
            <span className="block text-sm font-semibold text-emerald-700">{best === big.slug ? L(`${name}'s test chose it`, `اختبار ${name} اختاره`) : t(big.fitText)}</span>
            <b className="block text-xl text-slate-900">{t(big.title)}</b>
            {t(big.summary) && <span className="line-clamp-2 text-sm text-slate-600">{t(big.summary)}</span>}
            {waysOfCard(big)
              ? <><span className="block text-sm text-slate-600">{L(`${big.levels} level(s)`, arCount(big.levels, AR_NOUN.level))}</span><WaysLine w={waysOfCard(big)} /></>
              : <span className="block text-sm text-slate-600">{[...waysOf(big), L(`${big.levels} level(s)`, arCount(big.levels, AR_NOUN.level))].join(' · ')}</span>}
            <span className="flex min-h-12 items-center justify-center rounded-2xl bg-indigo-600 font-bold text-white">{big.button === 'BOOK' ? L('Know more and book', 'اعرف أكتر واحجز') : L('Know more', 'اعرف أكتر')}</span>
          </span>
        </button>
      )}
      {rest.length > 0 && (
        <div>
          {big && <h3 className="mb-2 text-base font-semibold text-slate-900">{L('The other courses', 'باقي الكورسات')}</h3>}
          <ul className="space-y-2">
            {rest.map((c) => (
              <li key={c.slug}>
                <button type="button" data-testid="course-card" onClick={() => onOpen(c.slug)} className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-2 text-start hover:border-slate-400">
                  <CoursePicture c={c} className="h-16 w-20 shrink-0 rounded-xl" />
                  <span className="min-w-0 flex-1"><b className="block truncate text-slate-900">{t(c.title)}</b>
                    <span className="block text-sm text-slate-600">{ageText(c.minAge, c.maxAge, ar)}</span>
                    <span className={`block text-xs font-semibold ${c.bookable ? 'text-emerald-700' : c.fit === 'ENROLLED' ? 'text-blue-700' : 'text-slate-500'}`}>{t(c.fitText)}</span>
                    {c.fit !== 'ENROLLED' && <WaysLine w={waysOfCard(c)} />}</span>
                  {c.bookable ? badge(c) : c.fit !== 'ENROLLED' ? <Lock className="me-2 h-4 w-4 shrink-0 text-slate-400" aria-hidden /> : null}
                </button>
                {c.fit === 'ENROLLED' && (c as CourseCard & { next?: NextWish }).next && <NextLevelWish n={(c as CourseCard & { next?: NextWish }).next!} />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
