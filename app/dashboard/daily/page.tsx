'use client'

/**
 * N1 Nova Daily — the child's page: the game of the day (+ a few extras, then «enough for today»), the streak with its grace
 * day, the 10 thinking skills (the child compared with itself only). Graded on the server.
 */
import { feel } from '@/lib/daily/feel'
import { SkillSky, QuietSwitch } from '@/components/daily/SkillSky'
import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { GamePlayer } from '@/components/daily/GamePlayer'
import { GameIntro } from '@/components/daily/Sym'
import { PuzzleShare } from '@/components/daily/PuzzleShare'
import { MonthReport } from '@/components/daily/MonthReport'
import { SKILL_NAMES, type Round, type Skill } from '@/lib/daily/rules'

type Game = { id: string; titleAr: string; titleEn: string; skill: Skill; extra: boolean; played: null | { correct: boolean; score: number; max: number; flag: string | null }; round: Round | null; imageId: string | null; voiceId: string | null; trial?: boolean }
type Day = null | { allowed: false } | { allowed: true; rest?: boolean; day: string; share?: boolean; games: Game[]; streak: { days: number; playedToday: boolean; graceUsed: number }; skills: { skill: Skill; level: number; played: number }[]; total: number }
type Result = { correct: boolean; score: number; max: number; flag: string | null; why: { ar: string; en: string } | null }

export default function DailyPage() {
  useI18n()
  const qc = useQueryClient()
  // N3: a parent plays with a young child (?child=<studentId>)
  const child = useSearchParams().get('child')
  const { data, isLoading } = useQuery({ queryKey: ['daily-me', child], queryFn: () => fetchApi<Day>(child ? `/api/daily?studentId=${child}&day=1` : '/api/daily') })
  const [open, setOpen] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const play = useMutation({
    mutationFn: (v: { gameId: string; answer: unknown; ms: number }) => fetchApi<Result>('/api/daily', { method: 'POST', body: JSON.stringify(child ? { ...v, studentId: child } : v) }),
    onSuccess: (r) => { feel(r.correct); setResult(r); void qc.invalidateQueries({ queryKey: ['daily-me'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading) return <p className="p-6 text-center text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  if (!data) return <p className="p-6 text-center text-slate-500" data-testid="daily-off">{L('Nova Daily is not open yet.', 'Nova Daily لسه مش مفتوح.')}</p>
  if (!data.allowed) return <p className="p-6 text-center text-slate-500">{L('Nova Daily opens once you join a group.', 'Nova Daily بيفتح لما تشترك في جروب.')}</p>
  const g = data.games.find((x) => x.id === open)
  const left = data.games.filter((x) => !x.played)
  return (
    <div className="mx-auto max-w-xl space-y-4 p-3 sm:p-4">
      <header className="flex items-center justify-between rounded-3xl bg-gradient-to-l from-indigo-600 to-sky-500 p-4 text-white">
        <div><p className="text-xs opacity-80">{L('Nova Daily', 'Nova Daily')}</p><h1 className="text-xl font-extrabold">{L('Brain gym', 'جيم المخ')} 🧠</h1></div>
        <div className="text-center" data-testid="daily-streak"><p className="text-3xl font-extrabold">🔥 {data.streak.days}</p><p className="text-xs opacity-90">{L('days in a row', 'يوم ورا بعض')}</p></div>
      </header>
      {g?.round && !result && (
        <section className="rounded-3xl border bg-white p-4">
          <h2 className="mb-3 font-bold">{L(g.titleEn || g.titleAr, g.titleAr)}</h2>
          <GameIntro imageId={g.imageId} voiceId={g.voiceId} />
          <GamePlayer key={g.id} round={g.round} busy={play.isPending} onAnswer={(answer, ms) => play.mutate({ gameId: g.id, answer, ms })} />
        </section>
      )}
      {result && (
        <section className={`rounded-3xl p-5 text-center ${result.correct && !result.flag ? 'bg-emerald-50' : 'bg-amber-50'}`} data-testid="daily-result">
          <p className="text-4xl">{result.correct && !result.flag ? '🎉' : '💪'}</p>
          <p className="mt-2 text-lg font-bold">{result.flag ? L('That was too fast — take your time next game', 'ده كان سريع أوي — خد وقتك في اللعبة الجاية') : result.correct ? L('Brilliant!', 'برافو عليك!') : L(`Good try: ${result.score} of ${result.max}`, `محاولة حلوة: ${result.score} من ${result.max}`)}</p>
          {result.why && <p className="mt-1 text-sm text-slate-600">💡 {L(result.why.en, result.why.ar)}</p>}
          {result.correct && !result.flag && data.share && g && <div className="mt-4"><PuzzleShare title={L(g.titleEn || g.titleAr, g.titleAr)} days={data.streak.days} /></div>}
          <button type="button" onClick={() => { setResult(null); setOpen(null) }} className="mt-4 h-11 rounded-2xl bg-slate-900 px-6 font-bold text-white">{L('OK', 'تمام')}</button>
        </section>
      )}
      {!g && !result && (
        <section className="space-y-2">
          {data.rest && <p className="rounded-2xl border bg-white p-4 text-center text-slate-600" data-testid="daily-rest">{L('No game today — a day off. Your streak is safe 😊', 'مفيش لعبة النهارده — يوم إجازة. العدّاد بتاعك في أمان 😊')}</p>}
          {!data.rest && data.games.length === 0 && <p className="rounded-2xl border bg-white p-4 text-center text-slate-500">{L('No game for your age yet — soon!', 'لسه مفيش لعبة على سنك — قريب!')}</p>}
          {data.games.map((x) => (
            <button key={x.id} type="button" disabled={!!x.played} onClick={() => { setOpen(x.id); void fetchApi('/api/daily/open', { method: 'POST', body: JSON.stringify({ gameId: x.id, studentId: child ?? undefined }) }).catch(() => undefined) }} data-testid="daily-game"
              className={`flex w-full items-center gap-3 rounded-2xl border p-4 text-start ${x.played ? 'bg-slate-50 opacity-70' : 'bg-white hover:border-indigo-300'}`}>
              <span className="text-2xl">{x.played ? (x.played.correct ? '✅' : '☑️') : x.extra ? '🎲' : '⭐'}</span>
              <span className="flex-1"><b>{L(x.titleEn || x.titleAr, x.titleAr)}</b><br /><span className="text-xs text-slate-500">{x.trial ? L('A new game — you are the first to try it', 'لعبة جديدة — انت من أول اللي يجرّبوها') : x.extra ? L('Extra game', 'لعبة زيادة') : L('Game of the day', 'لعبة اليوم')} · {L(SKILL_NAMES[x.skill]?.[0] ?? x.skill, SKILL_NAMES[x.skill]?.[1] ?? x.skill)}</span></span>
            </button>
          ))}
          {data.games.length > 0 && !left.length && <p className="rounded-2xl bg-indigo-50 p-3 text-center text-sm text-indigo-900" data-testid="daily-enough">{L('Enough for today — see you tomorrow! 👋', 'كفاية النهارده — نشوفك بكرة! 👋')}</p>}
        </section>
      )}
      <section className="rounded-3xl border bg-white p-4">
        <h2 className="mb-2 text-sm font-bold">{L('My thinking skills', 'مهارات التفكير بتاعتي')}</h2>
        <SkillSky skills={data.skills} />
        <ul className="grid grid-cols-2 gap-2">{data.skills.map((s) => (
          <li key={s.skill} className="rounded-xl bg-slate-50 p-2 text-xs"><span className="font-semibold">{L(SKILL_NAMES[s.skill][0], SKILL_NAMES[s.skill][1])}</span>
            <span className="mt-1 flex gap-0.5" aria-label={`${s.level}/4`}>{[1, 2, 3, 4].map((n) => <span key={n} className={`h-2 flex-1 rounded-full ${n <= s.level ? 'bg-indigo-500' : 'bg-slate-200'}`} />)}</span></li>
        ))}</ul>
      </section>
      <MonthReport studentId={child ?? undefined} />
      <QuietSwitch />
    </div>
  )
}
