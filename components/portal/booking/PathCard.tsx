'use client'

/**
 * The first step of booking (owner 13/12): one short test in two parts — which track, then which level — BEFORE any course
 * is chosen. After it: the course we suggest, where the child starts and why. «I know the course» skips it.
 */
import Link from 'next/link'
import { Check, Share2 } from 'lucide-react'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { ageText } from '@/lib/site/courses'
import type { CourseCard, Person } from './types'

const both = (en: string, ar: string) => L(en || ar, ar || en)
const testLink = (person: Person, slug: string) => `/t/${slug}?person=${encodeURIComponent(person.key)}&src=family&back=${encodeURIComponent(`/dashboard/my-family?person=${person.key}`)}`
const go = 'flex min-h-14 w-full items-center justify-center rounded-2xl bg-emerald-700 px-5 text-lg font-bold text-white hover:bg-emerald-800'

/** The robot pin of «discover the path». */
function Pin({ className, color }: { className: string; color: string }) {
  return (
    <svg viewBox="0 0 64 80" className={className} aria-hidden>
      <path d="M16 46h32L32 78z" fill={color} /><rect x="2" y="2" width="60" height="50" rx="16" fill={color} />
      <rect x="11" y="13" width="42" height="27" rx="9" fill="#12294a" /><circle cx="23" cy="26" r="5" fill="#7fe3d4" /><circle cx="41" cy="26" r="5" fill="#7fe3d4" />
    </svg>
  )
}

export function PathCard({ person, courses, onOpen, onSkip }: { person: Person; courses: CourseCard[]; onOpen: (slug: string) => void; onSkip: () => void }) {
  const ar = useI18n().locale === 'ar'
  const track = person.path?.track ?? null
  const level = person.path?.level ?? null
  const name = person.firstName

  if (track) {
    const course = courses.find((c) => c.slug === track.courseSlug) ?? null
    const ages = course ? ageText(course.minAge, course.maxAge, ar) : ''
    const why = [
      person.age != null && ages ? L(`${name} is ${person.age}; the course: ${ages}`, `سن ${name} ${arCount(person.age, AR_NOUN.year)}، والكورس ${ages}`) : '',
      both(track.textEn, track.textAr), level ? both(level.textEn, level.textAr) : '',
    ].filter(Boolean)
    return (
      <section data-testid="path-result" className="space-y-4">
        <div className="rounded-3xl bg-emerald-50 p-6 text-center">
          <Pin color="#2f9e78" className="mx-auto h-24" />
          <p className="mt-2 text-sm text-emerald-800">{L(`${name}'s path`, `طريق ${name}`)}</p>
          <h3 className="text-2xl font-bold text-slate-900">{course ? (ar ? course.title.ar : course.title.en) : both(track.titleEn, track.titleAr)}</h3>
          {level && <p className="text-base font-semibold text-slate-800">{both(level.titleEn, level.titleAr)}</p>}
        </div>
        {why.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4"><p className="font-bold text-slate-900">{L('Why this one?', 'ليه اخترناه؟')}</p>
            <ul className="mt-2 space-y-1.5 text-sm text-slate-700">{why.map((w) => <li key={w} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden />{w}</li>)}</ul></div>
        )}
        {course && <button type="button" onClick={() => onOpen(course.slug)} className={go}>{L(`See what ${name} will make`, `شوف ${name} ${person.gender === 'FEMALE' ? 'هتعمل' : 'هيعمل'} إيه`)}</button>}
        {/* S939 (owner 15/12): share the path from here too (the result card /t/r/<token>, no child data beyond the first name) */}
        <button type="button" data-testid="path-share" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-white text-sm font-semibold text-emerald-800"
          onClick={async () => {
            const url = `${window.location.origin}/t/r/${(level ?? track).token}`
            const text = L(`${name}'s path at TechNova`, `طريق ${name} في TechNova`)
            try { if (navigator.share) { await navigator.share({ title: text, text, url }); return } } catch (e) { if ((e as Error).name === 'AbortError') return }
            try { await navigator.clipboard.writeText(url); notify.success(L('Link copied', 'اتنسخ اللينك')) } catch { window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, '_blank') }
          }}><Share2 className="h-4 w-4" aria-hidden />{L('Share', 'شارك')}</button>
        {person.test && <Link href={testLink(person, person.test)} className="flex min-h-11 items-center justify-center text-sm font-semibold text-blue-700">{L('Not right? Take the test again', 'النتيجة مش مناسبة؟ عيد الاختبار')}</Link>}
      </section>
    )
  }
  if (!person.test) return null
  const now = courses.find((c) => c.fit === 'ENROLLED')
  // already learning with us: the courses come first, the test is one quiet line
  if (now) return (
    <section data-testid="path-learning" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-blue-50 p-4 text-sm text-blue-900">
      <span>{L(`${name} is learning ${now.title.en} now.`, `${name} في ${now.title.ar} دلوقتي.`)}</span>
      <Link href={testLink(person, person.test)} className="inline-flex min-h-11 items-center font-semibold underline">{L('Want another course? Take the test', 'عايز كورس تاني؟ ابدأ بالاختبار')}</Link>
    </section>
  )
  return (
    <section data-testid="path-start">
      <div className="keep-light space-y-4 rounded-3xl p-5 text-white" style={{ backgroundColor: '#0c2340' }}>
        <div className="text-center">
          <Pin color="#fbbf24" className="mx-auto h-24" />
          <h3 className="mt-3 text-2xl font-bold">{L(`First, let's find ${name}'s path`, `نكتشف طريق ${name} الأول`)}</h3>
          <p className="text-sm" style={{ color: '#cbd5e1' }}>{L('One test in two parts, about 5 minutes', 'اختبار واحد من جزئين، حوالي 5 دقايق')}</p>
        </div>
        <ul className="space-y-2">
          {([[L('Which track?', 'أنهي مسار؟'), L('What they love and how they think', 'بيحب إيه وبيفكر إزاي'), '#60a5fa'], [L('Which level?', 'أنهي مستوى؟'), L('What they know already; it stops when it gets hard', 'يعرف إيه قبل كده، وبيقف لو صعب عليه'), '#f28b78']] as const).map(([t, d, color]) => (
            <li key={t} className="flex items-center gap-3 rounded-2xl p-3" style={{ backgroundColor: '#17365f' }}><Pin color={color} className="h-11 shrink-0" /><span><b className="block">{t}</b><span className="text-sm" style={{ color: '#cbd5e1' }}>{d}</span></span></li>
          ))}
        </ul>
        <Link href={testLink(person, person.test)} className={go}>{L('Start', 'يلا نبدأ')}</Link>
      </div>
      <button type="button" onClick={onSkip} className="mt-2 min-h-11 w-full text-sm font-semibold text-blue-700">{L('I know the course I want. Show the courses', 'عارف الكورس اللي عايزه؟ شوف الكورسات')}</button>
    </section>
  )
}
