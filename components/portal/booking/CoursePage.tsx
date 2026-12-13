'use client'

/**
 * One course for one child (owner 13/12): its photos and videos, what the child will make and be able to do, the parents'
 * questions, then the ways to learn it with the price. Everything written here comes from the courses page (the owner's).
 * Opens over the whole screen; the booking button stays at the bottom.
 */
import { Fragment, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { createPortal } from 'react-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowRight, Check, Loader2, Wrench } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { useEscape } from '@/hooks/use-escape'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { ageText, SECTION_LABEL, type SectionKey } from '@/lib/site/courses'
import { youtubeEmbed } from '@/lib/site/items'
import { CourseMedia } from '@/components/site/CourseMedia'
import { CoursePicture } from './CourseCards'
import type { FamilyCoursePage, Person } from './types'

type Bi = { en?: string; ar?: string }

export function CoursePage({ person, slug, onBook, onClose }: { person: Person; slug: string; onBook: () => void; onClose: () => void }) {
  const { locale, dir } = useI18n()
  const ar = locale === 'ar'
  const t = (x?: Bi | null) => (ar ? x?.ar || x?.en : x?.en || x?.ar) ?? ''
  useEscape(onClose)
  const url = `/api/guardian-portal/family/courses/${encodeURIComponent(slug)}`
  const { data: c, error } = useQuery({ queryKey: ['family-course', person.key, slug], queryFn: () => fetchApi<FamilyCoursePage>(`${url}?person=${encodeURIComponent(person.key)}`), retry: false })
  const [asked, setAsked] = useState<string[]>([])
  const want = useMutation({
    mutationFn: (about: 'COURSE' | 'ONE_TO_ONE') => fetchApi(url, { method: 'POST', body: JSON.stringify({ person: person.key, about }) }),
    onSuccess: (_r, about) => { setAsked((a) => [...a, about]); notify.success(L('Got it. TechNova will call you.', 'وصلنا. TechNova هتكلمك.')) }, onError: (e: Error) => notify.error(e.message),
  })
  const name = person.firstName
  const money = (n: number) => <span className="whitespace-nowrap"><span dir="ltr">{n.toLocaleString('en-US')}</span> {L('EGP', 'ج.م')}</span>

  const body = (c: FamilyCoursePage) => {
    const sessions = c.levelList.reduce((n, l) => n + l.sessions, 0)
    const yt = youtubeEmbed(c.sections.preview?.videoUrl)
    const list = (items: Bi[] | undefined, icon: ReactNode) => items?.length ? <ul className="space-y-2">{items.map((x, i) => <li key={i} className="flex gap-2 text-sm text-slate-700">{icon}<span>{t(x)}</span></li>)}</ul> : null
    const projects = c.levelList.flatMap((l, i) => (c.sections.levelProjects?.items ?? []).filter((p) => p.levelId === l.id).map((p) => ({ ...p, level: l.name, n: i + 1 })))
    const parts: Partial<Record<SectionKey, ReactNode>> = {
      outcomes: list(c.sections.outcomes?.items, <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden />),
      requirements: list(c.sections.requirements?.items, <Wrench className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden />),
      levelProjects: projects.length ? <ul className="grid gap-2 sm:grid-cols-2">{projects.map((p) => <li key={p.levelId} className={`rounded-2xl border p-3 ${c.startAt === p.n ? 'border-emerald-600 bg-emerald-50' : 'border-slate-200 bg-white'}`}><span className="text-xs font-semibold text-slate-500">{p.level}{c.startAt === p.n ? ` · ${L(`${name} starts here`, `${name} ${person.gender === 'FEMALE' ? 'هتبدأ' : 'هيبدأ'} من هنا`)}` : ''}</span><b className="block text-slate-900">{t(p.title)}</b>{t(p.text) && <span className="text-sm text-slate-600">{t(p.text)}</span>}</li>)}</ul> : null,
      levels: c.levelList.length ? <ol className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-3">{c.levelList.map((l) => <li key={l.id} className="flex justify-between gap-3 py-2 text-sm"><b className="text-slate-800">{l.name}</b><span className="text-slate-600">{L(`${l.sessions} sessions`, arCount(l.sessions, AR_NOUN.session))} · {L(`${l.months} month(s)`, arCount(l.months, AR_NOUN.month))}</span></li>)}</ol> : null,
      sessions: c.sessionsTitles.length ? <ol className="list-decimal space-y-1 ps-5 text-sm text-slate-700">{c.sessionsTitles.map((x, i) => <li key={i}>{t(x)}</li>)}</ol> : null,
      preview: yt ? <iframe src={yt} title={t(SECTION_LABEL.preview)} loading="lazy" className="aspect-video w-full rounded-2xl" allowFullScreen /> : c.sections.preview?.videoUrl ? <video src={c.sections.preview.videoUrl} controls playsInline preload="metadata" className="aspect-video w-full rounded-2xl bg-slate-900" /> : null,
      instructor: t(c.sections.instructor?.name) ? <div className="rounded-2xl border border-slate-200 bg-white p-3 text-sm"><b className="text-slate-900">{t(c.sections.instructor?.name)}</b><p className="text-slate-600">{t(c.sections.instructor?.bio)}</p></div> : null,
      certificate: <p className="text-sm text-slate-700">{L('A numbered certificate with a QR code at the end of every level. Anyone can check it.', 'شهادة برقم وQR في آخر كل مستوى، وأي حد يقدر يتأكد منها.')}</p>,
      nextLevel: c.nextLevel ? <p className="text-sm text-slate-700">{c.nextLevel.title}</p> : null,
      faq: c.sections.faq?.items?.length ? <div className="space-y-2">{c.sections.faq.items.map((f, i) => <details key={i} className="rounded-2xl border border-slate-200 bg-white p-3 text-sm"><summary className="min-h-6 cursor-pointer font-semibold text-slate-900">{t(f.q)}</summary><p className="mt-2 whitespace-pre-line text-slate-700">{t(f.a)}</p></details>)}</div> : null,
    }
    const way = (title: string, text: string, price: ReactNode, action?: ReactNode) => <li key={title} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3"><span className="min-w-0"><b className="block text-slate-900">{title}</b><span className="text-sm text-slate-600">{text}</span></span><span className="text-sm font-bold text-slate-900">{price}</span>{action}</li>
    const per = L(c.per === 'MONTH' ? 'a month' : 'a level', c.per === 'MONTH' ? 'في الشهر' : 'للمستوى')
    const ways = [
      c.modes.branch && way(L('At a branch', 'في الفرع'), L('A small group with the robots and kits', 'مع جروب صغير والروبوتات والأدوات'), c.branchPrice ? <>{money(c.branchPrice)} {per}</> : null),
      c.modes.online && way(L('Live online', 'لايف أونلاين'), L('A small group with an instructor, from home', 'جروب صغير مع مدرب من البيت'), c.price.online ? <>{money(c.price.online)} {per}</> : null),
      c.modes.recorded && way(L('Recorded', 'مسجّل'), L('Any time, at their own pace', 'في أي وقت وعلى راحته'), c.price.recorded ? <>{money(c.price.recorded)}{c.price.recordedDays ? ` / ${L(`${c.price.recordedDays} days`, arCount(c.price.recordedDays, AR_NOUN.day))}` : ''}</> : null),
      c.oneToOne && way('One-to-One', L('An instructor for one child', 'مدرب لوحده'), c.oneToOne.price ? <>{L('from', 'يبدأ من')} {money(c.oneToOne.price)}</> : null,
        c.oneToOne.canAsk ? <Link href={`/dashboard/my-children?child=${person.studentId}&tab=sessions`} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-300 text-sm font-semibold text-slate-800">{L('Choose a time', 'اختار ميعاد')}</Link>
          : <button type="button" disabled={want.isPending || asked.includes('ONE_TO_ONE')} onClick={() => want.mutate('ONE_TO_ONE')} className="min-h-11 w-full rounded-xl border border-slate-300 text-sm font-semibold text-slate-800 disabled:opacity-60">{asked.includes('ONE_TO_ONE') ? L('TechNova will call you', 'TechNova هتكلمك') : L('Ask for a call', 'اطلب مكالمة')}</button>),
    ].filter(Boolean)
    return (
      <>
        {c.media.length ? <CourseMedia media={c.media} ar={ar} title={t(c.title)} /> : <CoursePicture c={c} className="aspect-video w-full rounded-2xl" />}
        <div>
          <p className={`text-sm font-semibold ${c.fit === 'SUITABLE' || c.fit === 'OPENED' ? 'text-emerald-700' : 'text-slate-600'}`}>{[ageText(c.minAge, c.maxAge, ar), c.fit === 'SUITABLE' && (c.minAge != null || c.maxAge != null) ? L(`suits ${name}`, `مناسب لـ ${name}`) : t(c.fitText)].filter(Boolean).join(' · ')}</p>
          <h1 className="text-2xl font-bold text-slate-900">{t(c.title)}</h1>
          {t(c.summary) && <p className="mt-1 whitespace-pre-line text-slate-700">{t(c.summary)}</p>}
        </div>
        <dl className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-2xl bg-slate-100 p-3"><dd className="text-lg font-bold text-slate-900">{L(`${c.levels} level(s)`, arCount(c.levels, AR_NOUN.level))}</dd><dt className="text-xs text-slate-600">{c.startAt ? L(`${name} starts at level ${c.startAt}`, `${name} ${person.gender === 'FEMALE' ? 'هتبدأ' : 'هيبدأ'} من المستوى ${c.startAt}`) : L('A beginner starts at the first', 'المبتدئ بيبدأ من الأول')}</dt></div>
          <div className="rounded-2xl bg-slate-100 p-3"><dd className="text-lg font-bold text-slate-900">{L(`${sessions} sessions`, arCount(sessions, AR_NOUN.session))}</dd><dt className="text-xs text-slate-600">{L('in the whole course', 'في الكورس كله')}</dt></div>
        </dl>
        {c.order.map((k) => (c.on[k] && parts[k] ? <section key={k} className="space-y-2"><h2 className="text-lg font-bold text-slate-900">{k === 'outcomes' ? L(`At the end ${name} can…`, `في الآخر ${name} ${person.gender === 'FEMALE' ? 'هتقدر' : 'هيقدر'}…`) : t(SECTION_LABEL[k])}</h2>{parts[k]}</section> : <Fragment key={k} />))}
        {ways.length > 0 && <section className="space-y-2"><h2 className="text-lg font-bold text-slate-900">{L('How will they learn it?', person.gender === 'FEMALE' ? 'إزاي هتتعلمه؟' : 'إزاي هيتعلمه؟')}</h2><ul className="space-y-2">{ways}</ul></section>}
      </>
    )
  }

  const main = 'min-h-14 w-full rounded-2xl bg-emerald-700 text-lg font-bold text-white hover:bg-emerald-800 disabled:opacity-60'
  return createPortal(
    <div dir={dir} role="dialog" aria-modal="true" aria-label={c ? t(c.title) : L('The course', 'الكورس')} data-testid="family-course-page" className="fixed inset-0 z-50 flex flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-2xl items-center gap-1 px-2 py-1">
        <button type="button" onClick={onClose} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100"><ArrowRight className="h-4 w-4 ltr:rotate-180" aria-hidden />{L(`${name}'s courses`, `كورسات ${name}`)}</button>
      </div></header>
      <div className="flex-1 overflow-y-auto"><div className="mx-auto max-w-2xl space-y-6 p-4 pb-8">
        {error ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{L('This course is not open right now.', 'الكورس ده مش متاح دلوقتي.')}</p> : !c ? <Loader2 className="mx-auto mt-16 h-6 w-6 animate-spin text-slate-400" /> : body(c)}
      </div></div>
      {c && c.fit !== 'ENROLLED' && (
        <footer className="border-t border-slate-200 bg-white"><div className="mx-auto max-w-2xl space-y-1 p-3">
          {c.button === 'CLOSED' ? <p className="py-3 text-center font-semibold text-slate-700">{L('Booking is closed right now.', 'الحجز مقفول دلوقتي.')}</p>
            : c.button === 'INTEREST' ? <button type="button" disabled={want.isPending || asked.includes('COURSE')} onClick={() => want.mutate('COURSE')} className={main}>{asked.includes('COURSE') ? L('We will tell you when it opens', 'هنبلغك أول ما يفتح') : L('Tell me when it opens', 'بلّغوني لما يفتح')}</button>
            : c.bookable ? <button type="button" onClick={onBook} className={main}>{L('See the times and book', 'شوف المواعيد واحجز')}</button>
            : <><p className="text-center text-sm text-slate-600">{L(`This course does not suit ${name}'s age. A TechNova code opens it.`, `الكورس ده مش لسن ${name}. كود من TechNova بيفتحه.`)}</p><button type="button" onClick={onBook} className="min-h-12 w-full rounded-2xl border border-slate-300 font-semibold text-slate-800">{L('I have a code', 'عندي كود')}</button></>}
        </div></footer>
      )}
    </div>, document.body)
}
