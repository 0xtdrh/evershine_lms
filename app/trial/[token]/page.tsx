'use client'

/**
 * S1287: the family's trial-lesson report (link sent on WhatsApp, no sign-in): what the instructor saw, the level that fits,
 * and a group with a free seat → «Book this group» (/book/<groupId>, sign in / make an account first). API /api/public/trials/[token].
 */
import { use } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, MapPin, MessageCircle, Sparkles } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, dayName, useI18n } from '@/lib/i18n/client'
import { compactSlots } from '@/lib/groups/slot-text'
import { enjoyLine, fitLine, type Fit } from '@/lib/trials/rules'

type R = {
  childFirst: string; date: string; tried: string; instructor: string | null; fit: Fit; enjoy: number; strength: string; suggested: string | null
  group: { id: string; name: string; campus: string; slots: { dayOfWeek: number; time: string }[] | null } | null; branch: string; ask: string | null
}
const STARS = ['😐', '🙂', '🤩']

function View({ token }: { token: string }) {
  const { locale } = useI18n()
  const ar = locale === 'ar'
  const { data: r, isLoading, error } = useQuery({ queryKey: ['trial-report', token], queryFn: () => fetchApi<R>(`/api/public/trials/${token}`), retry: false })
  return (
    <div className="keep-light min-h-screen bg-slate-100 px-4 py-4" dir={ar ? 'rtl' : 'ltr'}>
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bglogo.png" alt="TechNova" className="h-12 w-auto" />
          <LanguageSwitch />
        </div>
        {isLoading && <div className="h-80 animate-pulse rounded-3xl bg-white" />}
        {error && !r && <p className="rounded-3xl bg-white p-8 text-center text-slate-600">{L('This report was not found — ask the branch for a new link.', 'التقرير ده مش موجود — اطلب من الفرع لينك جديد.')}</p>}
        {r && (
          <>
            <article className="space-y-4 rounded-3xl bg-white p-5 shadow-sm">
              <header className="space-y-1">
                <p className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600"><Sparkles className="h-4 w-4" />{L('Trial lesson report', 'تقرير الحصة التجريبية')}</p>
                <h1 className="text-2xl font-bold text-slate-900">{r.childFirst} 🌟</h1>
                <p className="text-sm text-slate-500">{r.tried}{r.instructor ? ` · ${L('with', 'مع')} ${r.instructor}` : ''}</p>
              </header>
              <div className="flex items-center gap-3 rounded-2xl bg-amber-50 p-3">
                <span className="text-3xl" aria-hidden>{STARS[Math.min(3, Math.max(1, r.enjoy)) - 1]}</span>
                <p className="text-sm font-medium text-amber-900">{enjoyLine(r.enjoy, ar)}</p>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-500">{L('What the instructor saw', 'المدرب لاحظ')}</p>
                <p className="text-base leading-relaxed text-slate-800">«{r.strength}»</p>
              </div>
              <div className="space-y-1 rounded-2xl bg-indigo-50 p-3">
                <p className="text-xs font-semibold text-indigo-700">{L('The level that fits', 'المستوى المناسب')}</p>
                <p className="font-bold text-indigo-900">{r.suggested ?? r.tried}</p>
                <p className="text-sm text-indigo-800">{fitLine(r.fit, ar)}</p>
              </div>
            </article>
            {r.group ? (
              <article className="space-y-3 rounded-3xl bg-white p-5 shadow-sm">
                <p className="text-xs font-semibold text-emerald-700">{L('A group with a seat for', 'جروب فيه مكان لـ')} {r.childFirst}</p>
                <p className="text-lg font-bold text-slate-900">{r.group.name}</p>
                <p className="flex items-center gap-1.5 text-sm text-slate-600"><MapPin className="h-4 w-4" />{r.group.campus}</p>
                {r.group.slots?.length ? <p className="flex items-center gap-1.5 text-sm text-slate-600"><CalendarDays className="h-4 w-4" />{compactSlots(r.group.slots, dayName, ar)}</p> : null}
                <a href={`/book/${r.group.id}`} className="flex min-h-12 items-center justify-center rounded-2xl bg-emerald-600 text-base font-bold text-white">{L('Book this group', 'احجز الجروب ده')}</a>
                <p className="text-center text-xs text-slate-400">{L('The seat is not held until you book.', 'المكان مش محجوز غير لما تحجز.')}</p>
              </article>
            ) : (
              <p className="rounded-3xl bg-white p-5 text-sm text-slate-600 shadow-sm">{L('No group of this level has a seat right now — the branch will call you as soon as one opens.', 'مفيش جروب في المستوى ده فيه مكان دلوقتي — الفرع هيكلّمك أول ما يفتح مكان.')}</p>
            )}
            {r.ask && <a href={r.ask} target="_blank" rel="noreferrer" className="flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-slate-200 bg-white text-sm font-semibold text-slate-700"><MessageCircle className="h-4 w-4" />{L('A question? WhatsApp the branch', 'عندك سؤال؟ كلّم الفرع واتساب')} ({r.branch})</a>}
          </>
        )}
      </div>
    </div>
  )
}

export default function TrialReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  return <I18nProvider defaults={{ staff: 'ar', portal: 'ar' }}><View token={token} /></I18nProvider>
}
