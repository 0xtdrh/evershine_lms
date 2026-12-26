'use client'

/**
 * R2: the LMS part of the printable monthly / level report — homework, quizzes, stars, projects, the instructor's words,
 * the skills chart (radar when 3+ skills are measured, bars always) and, for the parent, "book the next level".
 */

import { useState } from 'react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

export interface SkillScore { id: string; nameEn: string; nameAr: string; percent: number | null; items: number }
export interface LmsPart {
  homework?: { due: number; handedInPct: number | null; onTimePct: number | null; average: number | null }
  quizAverage?: number | null
  /** S75 reports: interactive activities finished + average */
  activities?: { done: number; average: number | null }
  /** S2482 / S2484: session marks done alone (information, never pass / fail) */
  marks?: { done: number; total: number; pct: number | null; learned: { ar: string; en: string }[] } | null
  stars: number
  projects: { titleEn: string; titleAr: string }[]
  quote: { text: string; date: string } | null
  topPhrase: { en: string; ar: string } | null
  skills: { scores: SkillScore[]; strong: SkillScore[]; weak: SkillScore[] } | null
}

const pct = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v)}%`)

function Radar({ scores, ar }: { scores: SkillScore[]; ar: boolean }) {
  const s = scores.filter((x) => x.percent != null)
  const n = s.length, R = 90, cx = 150, cy = 120
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n
    return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]
  }
  const ring = (v: number) => s.map((_, i) => pt(i, v).join(',')).join(' ')
  return (
    <svg viewBox="0 0 300 240" className="mx-auto h-56 w-full max-w-sm" role="img" aria-label={L('Skills chart', 'رسم المهارات')}>
      {[0.25, 0.5, 0.75, 1].map((v) => <polygon key={v} points={ring(v)} fill="none" stroke="#d1d5db" strokeWidth="1" />)}
      {s.map((_, i) => { const [x, y] = pt(i, 1); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke="#e5e7eb" /> })}
      <polygon points={s.map((k, i) => pt(i, (k.percent ?? 0) / 100).join(',')).join(' ')} fill="rgba(79,70,229,0.25)" stroke="#4f46e5" strokeWidth="2" />
      {s.map((k, i) => {
        const [x, y] = pt(i, 1.18)
        return <text key={k.id} x={x} y={y} fontSize="10" textAnchor={Math.abs(x - cx) < 10 ? 'middle' : x > cx ? 'start' : 'end'} dominantBaseline="middle" fill="#111827">{(ar && k.nameAr) || k.nameEn} {k.percent}%</text>
      })}
    </svg>
  )
}

export interface ReportEvent { id: string; titleEn: string; titleAr: string; date: string; skills: { en: string; ar: string }[] }

/** S1294: the events the child came to and what was practised there. */
function EventsPart({ events, ar }: { events?: ReportEvent[]; ar: boolean }) {
  if (!events?.length) return null
  return (
    <>
      <h3 className="mt-4 border-b border-gray-400 font-bold">{L('At our events', 'في فعالياتنا')}</h3>
      <ul className="my-1 space-y-1">
        {events.map((e) => <li key={e.id}>🎉 <strong>{ar ? e.titleAr : e.titleEn}</strong>{e.skills.length > 0 && <> — {L('practised', 'اتدرّب على')}: {e.skills.map((s) => (ar ? s.ar : s.en)).join('، ')}</>}</li>)}
      </ul>
    </>
  )
}

export interface ReportPlay { gym: { days: number; pct: number } | null; nova: { points: number | null; rankAr: string | null; rankEn: string | null } | null; needs: { homework: number; focusEn: string[]; focusAr: string[] } }
export function PlayPart({ play, ar }: { play?: ReportPlay | null; ar: boolean }) {
  if (!play) return null
  return (
    <>
      {(play.nova || play.gym) && <h3 className="mt-4 border-b border-gray-400 font-bold">{L('Nova and the brain gym', 'نوفا وجيم المخ')}</h3>}
      <ul className="my-1 space-y-1">
        {play.nova && <li>⭐ {play.nova.rankAr && <>{L('Rank', 'رتبته')}: <strong>{ar ? play.nova.rankAr : play.nova.rankEn}</strong></>}{play.nova.points !== null && <> · {L(`${play.nova.points} points this month`, `${play.nova.points} نقطة الشهر ده`)}</>}</li>}
        {play.gym && <li>🧠 {L(`Played on ${play.gym.days} days, ${play.gym.pct}% right`, `لعب ${arCount(play.gym.days, AR_NOUN.day)}، و${play.gym.pct}% صح`)}</li>}
      </ul>
      {(play.needs.homework > 0 || play.needs.focusAr.length > 0) && <>
        <h3 className="mt-4 border-b border-gray-400 font-bold">{L('What helps at home', 'المطلوب من البيت')}</h3>
        <ul className="my-1 space-y-1">
          {play.needs.homework > 0 && <li>📝 {L(`${play.needs.homework} homework not handed in yet`, `${arCount(play.needs.homework, AR_NOUN.homework)} لسه ماتسلمش`)}</li>}
          {play.needs.focusAr.length > 0 && <li>🧠 {L('Practise in the brain gym: ', 'تدريب في جيم المخ على: ')}{(ar ? play.needs.focusAr : play.needs.focusEn).join('، ')}</li>}
        </ul>
      </>}
    </>
  )
}

export function ReportLmsPart({ lms, events, kind, nextLevel, studentId, groupId, isParent }: {
  lms: LmsPart | null | undefined; events?: ReportEvent[]; kind: 'MONTHLY' | 'LEVEL'
  nextLevel?: { nextLevel: string | null; asked: boolean } | null; studentId: string; groupId: string; isParent: boolean
}) {
  const { locale } = useI18n()
  const ar = locale === 'ar'
  const [asked, setAsked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  if (!lms) return <EventsPart events={events} ar={ar} />
  const name = (k: { nameEn: string; nameAr: string }) => (ar && k.nameAr) || k.nameEn
  const measured = lms.skills?.scores.filter((s) => s.percent != null) ?? []
  const ask = async () => {
    setBusy(true); setErr(null)
    try { await fetchApi(`/api/students/${studentId}/next-level`, { method: 'POST', body: JSON.stringify({ group: groupId }) }); setAsked(true) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const hasLearning = (lms.homework && lms.homework.due > 0) || lms.quizAverage != null || (lms.activities?.done ?? 0) > 0 || (lms.marks?.done ?? 0) > 0 || lms.stars > 0 || lms.projects.length > 0 || lms.quote || lms.topPhrase

  return (
    <>
      {hasLearning && (
        <>
          <h3 className="mt-4 border-b border-gray-400 font-bold">{L('Learning on the platform', 'التعلّم على المنصة')}</h3>
          <div className="my-1 space-y-1">
            {lms.homework && lms.homework.due > 0 && <p>{L('Homework handed in', 'الواجبات اللي اتسلّمت')}: <strong>{pct(lms.homework.handedInPct)}</strong> {L('of', 'من')} {lms.homework.due} · {L('on time', 'في معادها')} {pct(lms.homework.onTimePct)} · {L('average grade', 'متوسط الدرجة')} <strong>{pct(lms.homework.average)}</strong></p>}
            {lms.quizAverage != null && <p>{L('Quiz average', 'متوسط الكويزات')}: <strong>{pct(lms.quizAverage)}</strong></p>}
            {!!lms.activities?.done && <p>{L('Interactive activities finished', 'أنشطة تفاعلية خلّصها')}: <strong>{lms.activities.done}</strong>{lms.activities.average != null && <> · {L('average', 'المتوسط')} <strong>{pct(lms.activities.average)}</strong></>}</p>}
            {!!lms.marks?.done && <p>✅ {L('Learned to do alone', 'اتعلّم يعمل لوحده')}: <strong>{lms.marks.learned.map((m) => (ar ? m.ar : m.en)).join('، ')}</strong> <span className="text-xs text-gray-500">({lms.marks.done} {L('of', 'من')} {lms.marks.total} {L('session marks', 'علامة حصة')})</span></p>}
            {lms.stars > 0 && <p>⭐ {L(`Star of the session ${lms.stars} time(s)`, `نجم الحصة ${lms.stars} مرة`)}</p>}
            {lms.projects.length > 0 && <p>{L('Projects in the gallery', 'مشاريع في المعرض')}: {lms.projects.map((p) => (ar ? p.titleAr : p.titleEn)).join(' · ')}</p>}
            {lms.topPhrase && <p>{L('The instructor says most often', 'أكتر جملة قالها المدرب')}: <strong>“{ar ? lms.topPhrase.ar : lms.topPhrase.en}”</strong></p>}
            {lms.quote && <p>{L("Instructor's latest comment", 'آخر تعليق من المدرب')}: “{lms.quote.text}”</p>}
          </div>
        </>
      )}

      {measured.length > 0 && (
        <>
          <h3 className="mt-4 border-b border-gray-400 font-bold">{L('Skills', 'المهارات')}</h3>
          {measured.length >= 3 && <Radar scores={lms.skills!.scores} ar={ar} />}
          <table className="my-1 w-full text-xs">
            <tbody>
              {measured.map((k) => (
                <tr key={k.id}>
                  <td className="w-40 py-0.5">{name(k)}</td>
                  <td className="py-0.5"><div className="h-2 rounded bg-gray-200"><div className={`h-2 rounded ${k.percent! >= 75 ? 'bg-emerald-600' : k.percent! >= 50 ? 'bg-indigo-600' : 'bg-amber-500'}`} style={{ width: `${k.percent}%` }} /></div></td>
                  <td className="w-12 py-0.5 text-end">{k.percent}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          {lms.skills!.strong.length > 0 && <p className="text-xs">{L('Strong in', 'قوي في')}: <strong>{lms.skills!.strong.map(name).join('، ')}</strong></p>}
          {lms.skills!.weak.length > 0 && <p className="text-xs">{L('Needs practice in', 'محتاج يتمرّن على')}: <strong>{lms.skills!.weak.map(name).join('، ')}</strong></p>}
        </>
      )}

      {kind === 'LEVEL' && nextLevel && isParent && (
        <div className="mt-4 rounded border border-emerald-600 p-3 print:hidden">
          {nextLevel.asked || asked
            ? <p className="font-semibold text-emerald-700">✅ {L('We got your request for the next level — the branch will contact you.', 'وصلنا طلبك للمستوى الجاي — الفرع هيكلمك.')}</p>
            : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{L('Continue to', 'كمّل في')} <strong>{nextLevel.nextLevel ?? L('the next level', 'المستوى الجاي')}</strong>?</span>
                <button type="button" disabled={busy} onClick={ask} className="rounded bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">{L('Book the next level', 'احجز المستوى الجاي')}</button>
              </div>
            )}
          {err && <p className="mt-1 text-xs text-red-600">{err}</p>}
        </div>
      )}
    </>
  )
}
