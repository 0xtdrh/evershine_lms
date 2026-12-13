'use client'

/** The courses of one child (owner 13/12): the one that suits most is big, the rest are short lines; tap = the course page. */
import { Blocks, Lock, PlayCircle } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { ageText } from '@/lib/site/courses'
import { BADGE_TEXT } from '@/lib/site/course-page'
import type { CourseCard } from './types'

export function CoursePicture({ c, className }: { c: Pick<CourseCard, 'imageUrl' | 'color'>; className: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return c.imageUrl ? <img src={c.imageUrl} alt="" loading="lazy" className={`${className} object-cover`} />
    : <span className={`${className} flex items-center justify-center text-white`} style={{ backgroundColor: c.color || '#1d4ed8' }}><Blocks className="h-1/2 max-h-16 w-1/2" aria-hidden /></span>
}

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
            <span className="block text-sm text-slate-600">{[...waysOf(big), L(`${big.levels} level(s)`, arCount(big.levels, AR_NOUN.level))].join(' · ')}</span>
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
                    <span className={`block text-xs font-semibold ${c.bookable ? 'text-emerald-700' : c.fit === 'ENROLLED' ? 'text-blue-700' : 'text-slate-500'}`}>{t(c.fitText)}</span></span>
                  {c.bookable ? badge(c) : c.fit !== 'ENROLLED' ? <Lock className="me-2 h-4 w-4 shrink-0 text-slate-400" aria-hidden /> : null}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
