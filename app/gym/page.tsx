'use client'

/** N3 S1805: the public brain gym page — today's puzzle without an account, then «a free week» through a family account. */
import Link from 'next/link'
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { GamePlayer } from '@/components/daily/GamePlayer'
import { GameIntro } from '@/components/daily/Sym'
import { PuzzleShare } from '@/components/daily/PuzzleShare'
import { SKILL_NAMES, type Round, type Skill } from '@/lib/daily/rules'

type P = null | { day: string; titleAr: string; titleEn: string; skill: Skill; round: Round; imageId: string | null; voiceId: string | null }

export default function GymPage() {
  useI18n()
  const { data, isLoading } = useQuery({ queryKey: ['gym-today'], queryFn: () => fetchApi<P>('/api/public/daily') })
  const [res, setRes] = useState<{ correct: boolean; why: { ar: string; en: string } | null } | null>(null)
  const send = useMutation({ mutationFn: (answer: unknown) => fetchApi<{ correct: boolean; why: { ar: string; en: string } | null }>('/api/public/daily', { method: 'POST', body: JSON.stringify({ answer }) }), onSuccess: setRes })
  return (
    <main className="keep-light mx-auto min-h-screen max-w-xl space-y-4 bg-slate-50 p-4">
      <header className="rounded-3xl bg-gradient-to-l from-indigo-600 to-sky-500 p-5 text-white">
        <div className="flex items-center justify-between"><p className="text-xs opacity-80">TechNova · Nova Daily</p><span className="rounded-lg bg-white">{/* owner: a language button on every page */}<LanguageSwitch /></span></div>
        <h1 className="text-2xl font-extrabold">{L('Brain gym 🧠', 'جيم المخ 🧠')}</h1>
        <p className="mt-1 text-sm opacity-90">{L('A 2-minute thinking game a day for children 5–14. Try today\'s puzzle — no account needed.', 'لعبة تفكير دقيقتين كل يوم للأطفال من 5 لـ 14 سنة. جرّب لغز النهارده — من غير حساب.')}</p>
      </header>
      {isLoading && <p className="text-center text-slate-500">{L('Loading…', 'بيحمّل…')}</p>}
      {!isLoading && !data && <p className="rounded-2xl border bg-white p-4 text-center text-slate-600" data-testid="gym-closed">{L('Opening soon — follow TechNova.', 'قريب جدًا — تابع TechNova.')}</p>}
      {data && !res && (
        <section className="rounded-3xl border bg-white p-4" data-testid="gym-puzzle">
          <p className="text-xs text-slate-500">{L('Today\'s puzzle', 'لغز النهارده')} · {L(SKILL_NAMES[data.skill][0], SKILL_NAMES[data.skill][1])}</p>
          <h2 className="mb-3 font-bold">{L(data.titleEn || data.titleAr, data.titleAr)}</h2>
          <GameIntro imageId={data.imageId} voiceId={data.voiceId} />
          <GamePlayer round={data.round} busy={send.isPending} onAnswer={(a) => send.mutate(a)} />
        </section>
      )}
      {res && (
        <section className={`rounded-3xl p-5 text-center ${res.correct ? 'bg-emerald-50' : 'bg-amber-50'}`} data-testid="gym-result">
          <p className="text-4xl">{res.correct ? '🎉' : '💪'}</p>
          <p className="mt-2 text-lg font-bold">{res.correct ? L('Brilliant!', 'برافو!') : L('Nice try!', 'محاولة حلوة!')}</p>
          {res.why && <p className="mt-1 text-sm text-slate-600">💡 {L(res.why.en, res.why.ar)}</p>}
          {res.correct && data && <div className="mt-4"><PuzzleShare title={L(data.titleEn || data.titleAr, data.titleAr)} /></div>}
        </section>
      )}
      <section className="space-y-2 rounded-3xl border bg-white p-4 text-sm">
        <p className="font-bold">{L('Every day, a game at your child\'s level', 'كل يوم لعبة على مستوى ابنك')}</p>
        <ul className="list-disc space-y-1 ps-5 text-slate-600">
          <li>{L('10 thinking skills: steps, patterns, logic, memory…', '10 مهارات تفكير: ترتيب الخطوات، الأنماط، المنطق، الذاكرة…')}</li>
          <li>{L('Gets harder as your child grows — never a ranking against other children', 'بتصعب مع ابنك — من غير ترتيب قدام أطفال تانيين')}</li>
          <li>{L('A report every month for the parents', 'تقرير كل شهر للأهل')}</li>
        </ul>
        <Link href="/signup?callbackUrl=/dashboard/daily/family" className="flex h-12 items-center justify-center rounded-2xl bg-slate-900 font-bold text-white" data-testid="gym-signup">{L('Start the free week', 'ابدأ الأسبوع المجاني')}</Link>
        <Link href="/login?callbackUrl=/dashboard/daily/family" className="block text-center text-xs text-slate-500 underline">{L('I have an account', 'عندي حساب')}</Link>
      </section>
    </main>
  )
}
