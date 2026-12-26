'use client'

/** S2798: the child's follow-up page for his parent, opened from WhatsApp without signing in. To read only. */
import { use } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { StudyBoardView } from '@/components/study/StudyDays'
import type { StudyBoard } from '@/lib/study/rules'

interface Report {
  name: string; expiresAt: string; board: StudyBoard; next: string | null
  groups: { course: string; level: string | null; pct: number | null; sessions: { n: number; date: string; status: string }[] }[]
  homework: { done: number; waiting: number } | null
  words: { text: string; date: string; tip: string | null } | null
}
const card = 'space-y-2 rounded-2xl bg-white p-4 text-sm shadow-sm'
const day = (d: string) => new Date(d.length > 10 ? d : `${d}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'long', day: 'numeric', month: 'long', timeZone: d.length > 10 ? 'Africa/Cairo' : 'UTC' })
const MARK: Record<string, [string, string, string]> = { PRESENT: ['Came', 'حضر', 'bg-emerald-50 text-emerald-800'], LATE: ['Late', 'اتأخر', 'bg-amber-50 text-amber-800'], ABSENT: ['Absent', 'غاب', 'bg-rose-50 text-rose-800'], EXCUSED: ['Excused', 'غاب بعذر', 'bg-slate-100 text-slate-700'] }

function View({ token }: { token: string }) {
  const { dir } = useI18n()
  const { data: r, isLoading } = useQuery({
    queryKey: ['child-report', token], retry: false,
    queryFn: async () => { const a = await fetch(`/api/public/child-report/${token}`), j = await a.json(); if (!a.ok) throw new Error('x'); return j.data as Report },
  })
  return (
    <main className="keep-light min-h-screen bg-slate-100 px-3 py-4" dir={dir}>
      <div className="mx-auto max-w-lg space-y-3">
        <div className="flex items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bglogo.png" alt="TechNova" className="h-9 w-auto" /><LanguageSwitch />
        </div>
        {isLoading ? <div className="h-40 animate-pulse rounded-2xl bg-white" /> : !r ? (
          <div className={`${card} text-center`}><p className="text-base font-semibold text-slate-900">{L('This link is over or was stopped.', 'اللينك ده خلص أو اتوقف.')}</p><p className="text-slate-600">{L('Ask the branch for a new one, or sign in.', 'اطلب لينك جديد من الفرع، أو ادخل على حسابك.')}</p><Login /></div>
        ) : (
          <>
            <header className="rounded-2xl bg-indigo-700 p-4 text-white"><h1 className="text-xl font-bold">{L(`How is ${r.name} doing?`, `${r.name} عامل إيه؟`)}</h1>{r.next && <p className="mt-1 text-sm">{L(`Next session: ${day(r.next)}`, `الحصة الجاية: ${day(r.next)}`)}</p>}</header>
            {r.words && <section className={card}><h2 className="font-bold text-slate-900">💬 {L('The instructor says', 'كلمة المدرب')}</h2><p className="whitespace-pre-line text-slate-800">{r.words.text}</p>{r.words.tip && <p className="rounded-xl bg-amber-50 p-3 text-amber-900">🏠 {r.words.tip}</p>}<p className="text-xs text-slate-500">{day(r.words.date)}</p></section>}
            {r.groups.map((g, i) => (
              <section key={i} className={card}>
                <div className="flex items-start justify-between gap-2"><h2 className="font-bold text-slate-900">{g.course}{g.level ? ` · ${g.level}` : ''}</h2>{g.pct !== null && <span className="shrink-0 font-semibold text-slate-700">{L(`came to ${g.pct}%`, `حضر ${g.pct}%`)}</span>}</div>
                <ul className="flex flex-wrap gap-1.5">{g.sessions.map((s) => { const m = MARK[s.status] ?? MARK.EXCUSED; return <li key={s.date} className={`rounded-lg px-2 py-1 text-xs ${m[2]}`}>{L('Session', 'حصة')} {s.n}: {L(m[0], m[1])}</li> })}</ul>
              </section>
            ))}
            {r.homework && <section className={card}><h2 className="font-bold text-slate-900">✏️ {L('Homework', 'الواجبات')}</h2><p className="text-slate-800">{r.homework.waiting ? L(`${r.homework.waiting} waiting for him · ${r.homework.done} done`, `فاضل عليه ${arCount(r.homework.waiting, AR_NOUN.homework)} · عمل ${r.homework.done}`) : L('All done. Well done!', 'خلّصها كلها. برافو!')}</p></section>}
            {r.board.days > 0 && <section className={card}><h2 className="font-bold text-slate-900">📅 {L('Study days', 'أيام المذاكرة')}</h2><StudyBoardView b={r.board} /></section>}
            {!r.groups.length && !r.words && !r.board.days && <p className={`${card} text-center text-slate-600`}>{L('His first session has not started yet. The follow-up shows here after it.', 'أول حصة لسه ماجتش. المتابعة هتظهر هنا بعدها.')}</p>}
            <div className="text-center"><Login /></div>
            <p className="text-center text-xs text-slate-500">{L(`To read only, open until ${day(r.expiresAt)}. Do not send it to anyone outside the family.`, `للقراية بس، ومفتوح لحد ${day(r.expiresAt)}. ماتبعتوش لحد برا العيلة.`)}</p>
          </>
        )}
      </div>
    </main>
  )
}
const Login = () => <Link href="/login" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-indigo-600 px-5 text-sm font-semibold text-white">{L('Open my account', 'افتح حسابي')}</Link>

export default function ChildReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  return <I18nProvider><View token={token} /></I18nProvider>
}
