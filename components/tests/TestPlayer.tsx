'use client'

/**
 * 6-6: taking a test on the phone — cover → who (child's name, age, parent's mobile) → one question per screen with big
 * buttons → the result card (share it: S128) + the best groups with seats (S129) + «register».
 * د3 (owner 5/12): opened from the registration with ?person=<child>&back=<registration page> by a signed-in family →
 * no «who» screen (the account knows the child), the result is kept on the child, and «continue registration» goes back.
 */
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Share2 } from 'lucide-react'
import { shareLink } from '@/lib/share-link'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { seatsLeftText, type Card } from '@/lib/register/rules'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

type Q = { id: string; textEn: string; textAr: string; imageUrl: string | null; options: { id: string; textEn: string; textAr: string; imageUrl: string | null }[] }
type Cover = { kind: 'TRACK' | 'LEVEL'; slug: string; titleEn: string; titleAr: string; introEn: string | null; introAr: string | null; settings: { answeredBy: string; childFromAge: number; minAge: number | null; maxAge: number | null; askPhone: boolean }; count: number }
export type Result = { nextTest?: string | null; done: true; token: string; kind: string; slug: string; testTitleEn: string; testTitleAr: string; resultMode: string; childName: string | null; age: number | null; outcome: { key: string; titleEn: string; titleAr: string; textEn: string; textAr: string; imageUrl: string | null; emoji: string | null; courseSlug: string | null } | null; refCode?: string | null; forChild?: boolean }
const inp = 'h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-base outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100'
const tx = (en: string | null | undefined, ar: string | null | undefined) => L(en || ar || '', ar || en || '')
/** d3: only a page of this site may be the «back» link (never another site). */
export const safeBack = (v: string | null) => (v && v.startsWith('/') && !v.startsWith('//') && !v.includes('\\') ? v.slice(0, 400) : null)
function urlParams() {
  if (typeof window === 'undefined') return { person: null, gp: null, back: null, src: null, part2: false }
  const q = new URLSearchParams(window.location.search)
  return { person: q.get('person'), gp: q.get('gp'), back: safeBack(q.get('back')), src: q.get('src'), part2: q.get('part') === '2' }
}

/** «🚗 أركّب عربية» → the picture and the words apart (options written with an emoji first show as big picture cards) */
const splitEmoji = (s: string) => { const m = /^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*(.+)$/u.exec(s.trim()); return m ? { emoji: m[1], text: m[2] } : { emoji: '', text: s } }

export function TestPlayer({ cover }: { cover: Cover }) {
  const { locale } = useI18n()
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[locale === 'ar' ? 1 : 0] : m)
  const [stage, setStage] = useState<'COVER' | 'WHO' | 'Q' | 'DONE'>('COVER')
  const [who, setWho] = useState({ childName: '', age: '', name: '', phone: '' })
  const [token, setToken] = useState('')
  const [hint, setHint] = useState<'PARENT' | 'CHILD'>('PARENT')
  const [questions, setQuestions] = useState<Q[]>([]) // TRACK: all; LEVEL: the current one
  const [i, setI] = useState(0)
  const [step, setStep] = useState({ n: 1, total: cover.count })
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const [ctx] = useState(urlParams)
  const start = async () => {
    setBusy(true); setErr(null)
    try {
      const src = ctx.src
      const body = ctx.gp ? { gp: ctx.gp, source: 'EVENT_GUEST' } : ctx.person ? { person: ctx.person, source: src } : { childName: who.childName || null, age: who.age ? Number(who.age) : null, name: who.name || null, phone: who.phone || null, source: src }
      const r = await fetchApi<{ token: string; who: 'PARENT' | 'CHILD'; questions: Q[] | null; question: Q | null; total: number }>(`/api/public/tests/${cover.slug}/start`, { method: 'POST', body: JSON.stringify(body) })
      setToken(r.token); setHint(r.who)
      setQuestions(r.questions ?? (r.question ? [r.question] : [])); setI(0); setStep({ n: 1, total: r.total }); setStage('Q')
    } catch (e) { setErr(bi((e as Error).message)) } finally { setBusy(false) }
  }

  // 13/12 (owner): the two tests are one — «which track?» goes on to «which level?» by itself, then back to the booking page
  const known = !!ctx.person || !!ctx.gp // the child is known: nothing to type
  const twoParts = (!!ctx.person && ctx.src === 'family') || !!ctx.gp
  const started = useRef(false)
  useEffect(() => { if (ctx.part2 && known && !started.current) { started.current = true; void start() } }) // eslint-disable-line react-hooks/exhaustive-deps
  const finished = (r: Result) => {
    if (known && r.nextTest) {
      const q = new URLSearchParams({ ...(ctx.gp ? { gp: ctx.gp } : { person: ctx.person! }), part: '2', ...(ctx.src && { src: ctx.src }), ...(ctx.back && { back: ctx.back }) })
      window.location.assign(`/t/${r.nextTest}?${q}`)
    } else if (twoParts && ctx.back) window.location.assign(ctx.back) // a full load: the booking page must read the new result
    else { setResult(r); setStage('DONE') }
  }

  const pick = async (q: Q, optionId: string) => {
    if (busy) return
    setErr(null)
    if (cover.kind === 'TRACK') {
      const next = { ...answers, [q.id]: optionId }
      setAnswers(next)
      if (i + 1 < questions.length) { setI(i + 1); setStep({ n: i + 2, total: questions.length }); return }
      setBusy(true)
      try { finished(await fetchApi<Result>(`/api/public/tests/attempt/${token}`, { method: 'PUT', body: JSON.stringify({ answers: next }) })) }
      catch (e) { setErr(bi((e as Error).message)); setBusy(false) }
      return
    }
    setBusy(true)
    try {
      const r = await fetchApi<(Result & { done: true }) | { done: false; question: Q | null; step: number; total: number }>(`/api/public/tests/attempt/${token}`, { method: 'POST', body: JSON.stringify({ questionId: q.id, optionId }) })
      if (r.done) finished(r as Result)
      else if ('question' in r && r.question) { setQuestions([r.question]); setI(0); setStep({ n: r.step, total: r.total }) }
    } catch (e) { setErr(bi((e as Error).message)) } finally { setBusy(false) }
  }

  if (stage === 'DONE' && result) return <ResultCard r={result} showSuggestions back={ctx.back} />
  const q = questions[i]
  const ageOk = !who.age || ((cover.settings.minAge == null || Number(who.age) >= cover.settings.minAge) && (cover.settings.maxAge == null || Number(who.age) <= cover.settings.maxAge))
  const canStart = who.childName.trim().length >= 2 && !!who.age && ageOk && (!cover.settings.askPhone || who.phone.replace(/\D/g, '').length >= 10)

  return (
    <div className="space-y-4">
      {stage === 'COVER' && ctx.part2 && !err && <p role="status" className="rounded-3xl bg-white p-10 text-center font-semibold text-slate-600">{L('Part 2: which level?', 'الجزء التاني: أنهي مستوى؟')}</p>}
      {stage === 'COVER' && (!ctx.part2 || err) && (
        <section className="space-y-4 rounded-3xl bg-white p-6 text-center shadow-sm">
          <div className="text-5xl">{cover.kind === 'TRACK' ? '🧭' : '🎯'}</div>
          <h1 className="text-2xl font-bold text-slate-900">{tx(cover.titleEn, cover.titleAr)}</h1>
          {(cover.introEn || cover.introAr) && <p className="whitespace-pre-line text-slate-600">{tx(cover.introEn, cover.introAr)}</p>}
          <p className="text-sm text-slate-500">{L(`${cover.count} questions · about ${Math.max(1, Math.round(cover.count / 3))} min`, `${arCount(cover.count, AR_NOUN.question)} · حوالي ${arCount(Math.max(1, Math.round(cover.count / 3)), AR_NOUN.minute)}`)}</p>
          {err && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{err}</p>}
          <button type="button" disabled={busy} onClick={() => (known ? start() : setStage('WHO'))} className="min-h-14 w-full rounded-2xl bg-indigo-600 text-lg font-bold text-white active:scale-[0.98] disabled:opacity-60">{busy ? '…' : L('Start', 'يلا نبدأ')}</button>
          {ctx.back && <Link href={ctx.back} className="block text-sm font-semibold text-slate-500">{L('Skip: I know what I want', 'تخطّى: أنا عارف عايز إيه')}</Link>}
        </section>
      )}
      {stage === 'WHO' && (
        <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm">
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L("Child's first name", 'اسم الطفل')}<input className={inp} value={who.childName} onChange={(e) => setWho({ ...who, childName: e.target.value })} /></label>
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Age', 'السن')}
            <select className={inp} value={who.age} onChange={(e) => setWho({ ...who, age: e.target.value })}><option value="">—</option>{Array.from({ length: 30 }, (_, n) => n + 4).map((a) => <option key={a} value={a}>{L(`${a} years`, arCount(a, AR_NOUN.year))}</option>)}</select>
          </label>
          {!ageOk && <p className="text-sm text-rose-600">{L(`This test is for ages ${cover.settings.minAge ?? ''}–${cover.settings.maxAge ?? ''}.`, `الاختبار ده لسن ${cover.settings.minAge ?? ''}–${cover.settings.maxAge ?? ''}.`)}</p>}
          {cover.settings.askPhone && <>
            <label className="block space-y-1 text-sm font-medium text-slate-700">{L("Parent's name", 'اسم ولي الأمر')}<input className={inp} value={who.name} onChange={(e) => setWho({ ...who, name: e.target.value })} /></label>
            <label className="block space-y-1 text-sm font-medium text-slate-700">{L("Parent's mobile (WhatsApp)", 'موبايل ولي الأمر (واتساب)')}<input className={inp} dir="ltr" inputMode="tel" value={who.phone} onChange={(e) => setWho({ ...who, phone: e.target.value })} /></label>
            <p className="text-xs text-slate-500">{L('So we can send you the result and the best groups.', 'علشان نبعتلك النتيجة وأنسب الجروبات.')}</p>
          </>}
          {err && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{err}</p>}
          <button type="button" disabled={!canStart || busy} onClick={start} className="min-h-14 w-full rounded-2xl bg-indigo-600 text-lg font-bold text-white disabled:opacity-40">{busy ? '…' : L('Go', 'يلا')}</button>
        </section>
      )}
      {stage === 'Q' && q && (
        <section className="space-y-4 rounded-3xl bg-white p-5 shadow-sm motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2" key={q.id}>
          <div className="space-y-1">
            {twoParts && <p className="text-sm font-semibold text-slate-600">{cover.kind === 'TRACK' ? L('Part 1 of 2: the track', 'الجزء 1 من 2: المسار') : L('Part 2 of 2: the level', 'الجزء 2 من 2: المستوى')}</p>}
            <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${Math.min(100, (step.n / Math.max(1, step.total)) * 100)}%` }} /></div>
            <p className="text-xs text-slate-500">{L(`Question ${step.n}`, `سؤال ${step.n}`)}{cover.kind === 'TRACK' ? L(` of ${step.total}`, ` من ${step.total}`) : ''}{step.n === 1 ? ` · ${hint === 'CHILD' ? L('let the child answer', 'خلّي الطفل يجاوب') : L('the parent answers', 'ولي الأمر يجاوب')}` : ''}</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {q.imageUrl && <img src={q.imageUrl} alt="" className="max-h-48 w-full rounded-2xl object-contain" />}
          <h2 className="whitespace-pre-line text-xl font-bold leading-relaxed text-slate-900">{tx(q.textEn, q.textAr)}</h2>
          {(() => {
            const opts = q.options.map((o) => ({ ...o, ...splitEmoji(tx(o.textEn, o.textAr)) }))
            const cards = opts.every((o) => o.imageUrl || o.emoji)
            return (
              <div className={`grid gap-2 ${cards ? 'grid-cols-2' : ''}`}>
                {opts.map((o) => (
                  <button key={o.id} type="button" disabled={busy} onClick={() => pick(q, o.id)} className={`flex min-h-14 items-center gap-3 rounded-2xl border-2 border-slate-200 bg-white p-3 text-base font-semibold text-slate-800 transition hover:border-indigo-400 active:scale-[0.98] disabled:opacity-60 ${cards ? 'min-h-36 flex-col justify-center text-center' : 'text-start'}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {o.imageUrl ? <img src={o.imageUrl} alt="" className={cards ? 'h-20 w-full rounded-xl object-contain' : 'h-12 w-12 rounded-xl object-cover'} /> : o.emoji && <span className={cards ? 'text-5xl' : 'text-2xl'} aria-hidden>{o.emoji}</span>}
                    <span>{o.text}</span>
                  </button>
                ))}
              </div>
            )
          })()}
          {cover.kind === 'TRACK' && i > 0 && <button type="button" onClick={() => { setI(i - 1); setStep({ n: i, total: questions.length }) }} className="min-h-10 text-sm font-semibold text-slate-500">{L('Back', 'رجوع')}</button>}
          {err && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{err}</p>}
        </section>
      )}
    </div>
  )
}

export function ResultCard({ r, showSuggestions, back }: { r: Result; showSuggestions?: boolean; back?: string | null }) {
  useI18n()
  const [cards, setCards] = useState<Card[] | null>(null)
  const [signIn, setSignIn] = useState(false)
  const [enrolled, setEnrolled] = useState(false)
  useEffect(() => {
    if (!showSuggestions) return
    fetchApi<{ top: Card[]; signIn?: boolean; enrolled?: boolean }>(`/api/public/tests/attempt/${r.token}/suggest`).then((x) => { setCards(x.top); setSignIn(!!x.signIn); setEnrolled(!!x.enrolled) }).catch(() => setCards([]))
  }, [r.token, showSuggestions])
  const o = r.outcome
  const share = async () => {
    const url = `${window.location.origin}/t/r/${r.token}`
    const code = r.refCode ? L(`
Register with my code ${r.refCode}`, `
سجّل بالكود بتاعي ${r.refCode}`) : ''
    const text = L(`${r.childName ?? 'My child'}: ${o?.titleEn ?? ''} ${o?.emoji ?? ''} — TechNova`, `${r.childName ?? 'ابني'}: ${o?.titleAr ?? ''} ${o?.emoji ?? ''} — TechNova`) + code
    await shareLink(text, url)
  }
  const registerHref = `/register${o?.courseSlug ? `?course=${encodeURIComponent(o.courseSlug)}&src=test` : '?src=test'}`
  return (
    <div className="space-y-4">
      <section className="keep-light relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-500 p-6 text-center text-white shadow-lg motion-safe:animate-in motion-safe:zoom-in-95">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/bglogo.png" alt="TechNova" className="mx-auto h-12 w-auto rounded-xl bg-white/90 p-1" />
        <p className="mt-3 text-sm opacity-90">{r.childName ? L(`${r.childName}'s result`, `نتيجة ${r.childName}`) : L('The result', 'النتيجة')}</p>
        <div className="my-2 text-6xl">{o?.emoji ?? '⭐'}</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {o?.imageUrl && <img src={o.imageUrl} alt="" className="mx-auto my-2 max-h-40 rounded-2xl" />}
        <h1 className="text-2xl font-extrabold">{o ? tx(o.titleEn, o.titleAr) : L('Done!', 'خلص!')}</h1>
        {o && (o.textEn || o.textAr) && <p className="mt-2 whitespace-pre-line text-white/90">{tx(o.textEn, o.textAr)}</p>}
        {r.resultMode === 'SUGGEST' && <p className="mt-3 text-xs text-white/75">{L('A suggestion — TechNova confirms the best place with you.', 'اقتراح — TechNova بتأكد معاك أنسب مكان.')}</p>}
      </section>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={share} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white font-semibold text-slate-800"><Share2 className="h-5 w-5" />{L('Share', 'شارك')}</button>
        <Link href={back ?? registerHref} className="inline-flex min-h-12 items-center justify-center rounded-2xl bg-emerald-600 font-bold text-white">{back ? L('Continue registration', 'كمّل التسجيل') : L('Register now', 'سجّل دلوقتي')}</Link>
      </div>
      {r.forChild && <p className="text-center text-xs text-slate-500">{L("Saved on the child's file — the registration shows this course first.", 'اتحفظت على ملف الطفل — التسجيل هيعرض الكورس ده الأول.')}</p>}
      {r.refCode && showSuggestions && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-center text-sm text-amber-900">{L('Friends who register with your code: ', 'صحابك اللي يسجّلوا بالكود بتاعك: ')}<b dir="ltr">{r.refCode}</b></p>}
      {showSuggestions && signIn && <p className="rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-center text-sm text-indigo-900">{L('Times and prices show inside your account — «Register now» makes it in a minute.', 'المواعيد والأسعار بتظهر جوّه حسابك — «سجّل دلوقتي» بيعمله في دقيقة.')}</p>}
      {showSuggestions && enrolled && <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-center text-sm text-emerald-900">{L('Already learning in this course now — the result agrees.', 'بيتعلم في الكورس ده دلوقتي فعلاً — والنتيجة بتأكد إنه في مكانه.')}</p>}
      {showSuggestions && cards && cards.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold text-slate-900">{cards.every((c) => c.waiting) ? L('The best groups (full now — waiting list)', 'أنسب جروبات (كاملة دلوقتي — قايمة انتظار)') : L('Best groups with seats now', 'أنسب جروبات فيها مكان دلوقتي')}</h2>
          {cards.map((c) => (
            <Link key={c.key} href={`/register?course=${encodeURIComponent(c.slug)}&src=test`} className="block rounded-2xl border border-slate-200 bg-white p-3 text-sm shadow-sm">
              <p className="font-bold text-slate-900">{tx(c.title.en, c.title.ar)}</p>
              <p className="text-slate-600">{c.mode === 'ONLINE' ? `💻 ${L('Live online', 'أونلاين لايف')}` : c.mode === 'RECORDED' ? `🎬 ${L('Recorded', 'مسجّل')}` : `🏫 ${c.campusName}`}{c.groupName ? ` · ${c.groupName}` : ''}</p>
              {(() => { const st = seatsLeftText(c.free); return st ? <p className="text-xs font-semibold text-rose-600">{L(st.en, st.ar)}</p> : null })()}
            </Link>
          ))}
        </section>
      )}
    </div>
  )
}
