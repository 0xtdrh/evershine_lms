'use client'

/** S2748 — one plan, two papers: the teacher's guide of a session, and four small cards that go home with the children. Printed only. */
import { L, useI18n } from '@/lib/i18n/client'
import { isPractice, NEED_LABEL, PART_LABEL, plannedMinutes, type LessonPlan } from '@/lib/lesson-plan/rules'

export function GuideSheet({ number, titleAr, titleEn, plan, sub }: { number: number; titleAr: string; titleEn: string; plan: LessonPlan; sub?: string }) {
  const { pick } = useI18n()
  const title = pick(titleEn || titleAr, titleAr || titleEn), box = 'rounded border border-slate-400 p-2'
  const li = (rows: string[]) => <ul className="list-inside list-disc">{rows.map((x, i) => <li key={i}>{x}</li>)}</ul>
  const forKids = plan.parts.filter((p) => isPractice(p.type) || p.type === 'LEARN')
  return (
    <>
      <section className="mx-auto max-w-[210mm] space-y-2 bg-white p-6 text-[13px] leading-6 text-black" style={{ breakBefore: 'page' }} data-testid="guide-sheet">
        <header className="flex items-center gap-3 border-b-2 border-black pb-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bglogo.png" alt="TechNova" className="h-9" />
          <div className="flex-1"><p className="text-lg font-bold">{L(`Teacher’s guide — session ${number}`, `دليل المدرّسة: حصة ${number}`)}</p><p>{title}{sub && ` · ${sub}`}</p></div>
          <span>⏱ {plannedMinutes(plan)}′</span>
        </header>
        {plan.objective && <p><b>{L('Goal', 'هدف الحصة')}:</b> {plan.objective}</p>}
        <div className="grid grid-cols-2 gap-2">
          {!!plan.materials.length && <div className={box}><b>🧰 {L('Prepare', 'جهّزي')}</b>{li(plan.materials.map((m) => `${m.item} × ${m.count} ${m.per === 'STUDENT' ? L('for each child', 'لكل طفل') : m.per === 'TEAM' ? L(`for each team of ${plan.perTeam}`, `لكل فريق (${plan.perTeam})`) : L('for the class', 'للفصل كله')}`))}</div>}
          {!!(plan.setup.length || plan.safety.length) && <div className={box}>{!!plan.setup.length && <><b>{L('Before the session', 'قبل الحصة')}</b>{li(plan.setup)}</>}{!!plan.safety.length && <><b>🦺 {L('Safety', 'الأمان')}</b>{li(plan.safety)}</>}</div>}
        </div>
        {plan.parts.map((p, i) => (
          <div key={p.id} className={box} style={{ breakInside: 'avoid' }}>
            <p className="flex justify-between font-bold"><span>{i + 1}. {PART_LABEL[p.type][2]} {p.title || pick(PART_LABEL[p.type][0], PART_LABEL[p.type][1])}{p.safety && ' 🦺'}</span><span>{p.minutes}′ · {pick(...NEED_LABEL[p.need])}</span></p>
            {p.teacher && <p className="whitespace-pre-wrap">{p.teacher}</p>}
            {p.script && <p className="whitespace-pre-wrap border-s-4 border-slate-400 ps-2 italic">«{p.script}»</p>}
            {p.student && <p className="whitespace-pre-wrap">👧 {p.student}</p>}
            {p.mistakes && <p className="whitespace-pre-wrap"><b>{L('Common mistakes', 'أخطاء بتتكرر')}:</b> {p.mistakes}</p>}
          </div>
        ))}
        {!!plan.errors.length && <div className={box} style={{ breakInside: 'avoid' }}><b>🔧 {L('If something breaks', 'لو حاجة عطلت')}</b>{li(plan.errors.map((e) => [e.problem, e.cause, e.fix].filter(Boolean).join(' ← ')))}</div>}
      </section>
      <section className="mx-auto grid max-w-[210mm] grid-cols-2 gap-3 bg-white p-6 text-[13px] text-black" style={{ breakBefore: 'page' }} data-testid="child-cards">
        {[0, 1, 2, 3].map((n) => (
          <div key={n} className="space-y-1.5 rounded-xl border-2 border-dashed border-slate-500 p-3" style={{ breakInside: 'avoid' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/bglogo.png" alt="TechNova" className="h-6" />
            <p>{L('Name', 'الاسم')}: ______________________</p>
            <p className="text-base font-bold">{title}</p>
            <p className="font-semibold">{L('Today I did:', 'النهارده عملت:')}</p>
            <ul>{forKids.slice(0, 6).map((p) => <li key={p.id}>☐ {p.title || pick(PART_LABEL[p.type][0], PART_LABEL[p.type][1])}</li>)}</ul>
            {plan.parentMessage && <p className="whitespace-pre-wrap">💬 {plan.parentMessage}</p>}
            {plan.homework && <p className="whitespace-pre-wrap">🏠 {plan.homework}</p>}
          </div>
        ))}
      </section>
    </>
  )
}
