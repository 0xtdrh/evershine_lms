'use client'

/**
 * LMS L2: "My lessons". Student: their groups with every lesson (open ones can be opened, locked ones show a lock).
 * Parent: choose a child → what was learned so far (read-only). Bilingual (EN / عربي).
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Markdown } from '@/components/curriculum/BlockView'
import { AskEngineer } from '@/components/ask/AskEngineer'
import { FeeLockCard } from '@/components/lessons/FeeLockCard'
import { BookOpen, CheckCircle2, Loader2, Lock } from 'lucide-react'

interface StudentSession { id: string; number: number; titleEn: string; titleAr: string; open: boolean; current: boolean; inThisGroup: boolean; items: number; done: number; workKind?: 'EXPLAIN' | 'HOMEWORK' | 'EXAM'; lockedReason?: { en: string; ar: string } | null }
interface StudentGroup { group: { id: string; label: string; courseName: string; levelName: string; status: string; kind?: string }; feeLocked?: boolean; total: number; edition: { number: number } | null; news?: { at: string; added: { number: number; titleEn: string; titleAr: string }[] } | null; access?: { state: string; endsAt: string | null } | null; sessions: StudentSession[] }
interface ParentGroup { group: { id: string; label: string; courseName: string; levelName: string }; feeLocked?: boolean; total: number; sessions: { id: string; asked: number; number: number; titleEn: string; titleAr: string; objectivesEn: string | null; objectivesAr: string | null; items: number; done: number }[] }
interface MyData { mode: 'STUDENT' | 'PARENT'; kidMode?: boolean; groups: (StudentGroup | ParentGroup)[] }
interface Child { id: string; firstName: string; lastName: string }

/** Owner 14/12: while the platform fee is unpaid no lesson shows, old or new — one line instead of the list. */
function HiddenLessons({ n }: { n: number }) {
  return (
    <p data-testid="lessons-hidden" className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
      <Lock className="h-4 w-4 shrink-0 text-rose-500" aria-hidden />{L(`${n} lessons show again once the platform fee is paid.`, `${arCount(n, AR_NOUN.lesson)} — ترجع تظهر أول ما رسوم المنصة تتدفع.`)}
    </p>
  )
}

function StudentView({ groups, kid }: { groups: StudentGroup[]; kid: boolean }) {
  const { t, pick } = useI18n()
  return (
    <>
      {groups.map((g) => {
        const open = g.sessions.filter((s) => s.open)
        const finished = g.group.status === 'COMPLETED' && g.group.kind !== 'RECORDED'
        return (
          <Card key={g.group.id}>
            <CardHeader className="pb-2">
              <CardTitle className="flex flex-wrap items-center gap-2 text-base">{g.group.courseName} — {g.group.levelName}
                {g.feeLocked ? <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700"><Lock className="h-3 w-3" aria-hidden />{L('closed until paid', 'مقفول لحد الدفع')}</span>
                  : finished && open.length > 0 ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{L('finished · open for revision', 'خلص · مفتوح للمراجعة')}</span> : null}
              </CardTitle>
              <p className="text-xs text-slate-500">{g.group.label}{!g.feeLocked && <> · {t('les.progress', { done: open.filter((s) => s.items > 0 && s.done >= s.items).length, total: g.sessions.length })}</>}</p>
              {g.access?.endsAt && <p className="text-xs text-slate-500">{pick('Subscription until', 'الاشتراك لحد')} {new Date(g.access.endsAt).toLocaleDateString(pick('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })}</p>}
              {/* S906 (owner 12/12): new lessons were added to this course (shown 14 days) */}
              {g.news && g.news.added.length > 0 && (
                <div className="mt-2 rounded-xl border border-violet-200 bg-violet-50 p-2 text-xs text-violet-900" data-testid="lessons-news">
                  <p className="font-bold">✨ {pick('New in this course', 'جديد في الكورس ده')}</p>
                  <p>{g.news.added.map((s) => `${s.number}. ${pick(s.titleEn, s.titleAr) || t('cur.session', { n: s.number })}`).join(' · ')}</p>
                </div>
              )}
            </CardHeader>
            {g.feeLocked ? <CardContent><HiddenLessons n={g.total} /></CardContent> : <CardContent className={`grid gap-2 ${kid ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
              {g.sessions.map((s) => {
                const finished = s.items > 0 && s.done >= s.items
                const usable = s.open
                const title = pick(s.titleEn, s.titleAr) || t('cur.session', { n: s.number })
                const inner = (
                  <div className={`flex h-full items-start gap-3 rounded-xl border p-3 ${usable ? 'border-indigo-100 bg-white hover:shadow-md' : 'border-slate-100 bg-slate-50 opacity-70'} ${kid ? 'p-4' : ''}`}>
                    <span className={`flex shrink-0 items-center justify-center rounded-full font-bold ${kid ? 'h-12 w-12 text-lg' : 'h-9 w-9 text-sm'} ${finished ? 'bg-emerald-100 text-emerald-700' : usable ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-200 text-slate-500'}`}>
                      {finished ? <CheckCircle2 className="h-5 w-5" /> : usable ? s.number : <Lock className="h-4 w-4" />}
                    </span>
                    <span className="min-w-0">
                      <span className={`block font-semibold text-slate-800 ${kid ? 'text-lg' : 'text-sm'}`}>{title}</span>
                      <span className="block text-xs text-slate-500">
                        {!s.open ? (s.lockedReason ? pick(s.lockedReason.en, s.lockedReason.ar) : t('les.locked')) : s.items ? t('les.progress', { done: s.done, total: s.items }) : L('Content coming soon', 'المحتوى جاي قريب')}
                        {s.current ? ` · ${t('les.current')}` : ''}
                        {s.workKind === 'EXAM' && <b className="text-rose-700"> · {L('Exam', 'امتحان')}</b>}{s.workKind === 'HOMEWORK' && <b className="text-violet-700"> · {L('Homework', 'واجب')}</b>}
                      </span>
                    </span>
                  </div>
                )
                return usable ? <Link key={s.id} href={`/dashboard/my-lessons/${s.id}?g=${g.group.id}`}>{inner}</Link> : <div key={s.id}>{inner}</div>
              })}
            </CardContent>}
          </Card>
        )
      })}
    </>
  )
}

function ParentView({ groups, childId }: { groups: ParentGroup[]; childId: string }) {
  const { t, pick } = useI18n()
  return (
    <>
      {groups.map((g) => (
        <Card key={g.group.id}>
          <CardHeader className="pb-2">
            <CardTitle className="flex flex-wrap items-center gap-2 text-base">{g.group.courseName} — {g.group.levelName}{g.feeLocked && <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700"><Lock className="h-3 w-3" aria-hidden />{L('closed until paid', 'مقفول لحد الدفع')}</span>}</CardTitle>
            <p className="text-xs text-slate-500">{g.group.label}{!g.feeLocked && <> · {t('les.learned')}: {g.sessions.length} / {g.total}</>}</p>
          </CardHeader>
          <CardContent className="space-y-2">
            {g.sessions.map((s) => (
              <div key={s.number} className="rounded-lg border border-slate-100 p-3">
                <p className="text-sm font-semibold text-slate-800">{s.number}. {pick(s.titleEn, s.titleAr)} {s.items > 0 && <span className="text-xs font-normal text-slate-500">· {t('les.progress', { done: s.done, total: s.items })}</span>}</p>
                {pick(s.objectivesEn, s.objectivesAr) && <Markdown text={pick(s.objectivesEn, s.objectivesAr)} />}
                {s.asked > 0 && <div className="mt-2"><AskEngineer sessionId={s.id} groupId={g.group.id} studentId={childId} /></div>}
              </div>
            ))}
            {g.feeLocked ? <HiddenLessons n={g.total} /> : !g.sessions.length && <p className="text-sm text-slate-500">{t('les.none')}</p>}
          </CardContent>
        </Card>
      ))}
    </>
  )
}

export default function MyLessonsPage() {
  const { data: session } = useSession()
  const { t, dir } = useI18n()
  const role = session?.user?.role ?? ''
  const isParent = role === 'PARENT' || role === 'GUARDIAN'
  const { data: children } = useQuery({ queryKey: ['guardian-children'], queryFn: () => fetchApi<Child[]>('/api/guardian-portal/children'), enabled: isParent })
  const [child, setChild] = useState<string | null>(null)
  useEffect(() => { if (isParent && !child && children?.length) setChild(children[0].id) }, [isParent, child, children])
  const { data, isLoading, error } = useQuery({
    queryKey: ['my-lessons', child],
    queryFn: () => fetchApi<MyData>(`/api/lessons/my${child ? `?s=${child}` : ''}`),
    enabled: !!role && (!isParent || !!child),
  })
  return (
    <div className="space-y-5" dir={dir}>
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><BookOpen className="h-7 w-7 text-indigo-600" /> {t('les.title')}</h1>
        <p className="mt-1 text-sm text-slate-500">{t('les.subtitle')}</p>
      </div>
      {isParent && (children?.length ?? 0) > 1 && (
        <div className="flex flex-wrap gap-2">
          {children!.map((c) => (
            <button key={c.id} type="button" onClick={() => setChild(c.id)} className={`rounded-full border px-3 py-1 text-sm ${child === c.id ? 'border-indigo-400 bg-indigo-50 font-semibold text-indigo-700' : 'border-slate-200 text-slate-600'}`}>{c.firstName}</button>
          ))}
        </div>
      )}
      <FeeLockCard studentId={child} enabled={!!role && (!isParent || !!child)} />
      {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        : error ? <p className="text-sm text-slate-500">{(error as Error).message.includes('switched on') ? t('les.off') : (error as Error).message}</p>
        : !data?.groups.length ? <p className="text-sm text-slate-500">{t('les.none')}</p>
        : data.mode === 'PARENT' ? <ParentView groups={data.groups as ParentGroup[]} childId={child ?? ''} />
        : <StudentView groups={data.groups as StudentGroup[]} kid={!!data.kidMode} />}
    </div>
  )
}
