'use client'

/**
 * S597 (owner 9/12, parent piece 4): the first time a parent opens the home page — 3 small tips ON the page itself, one
 * after the other: «what needs you» → «your child's card» → «the money». The part it talks about is outlined and
 * scrolled into view; «Next» / «Got it». Shown once per phone (localStorage), a tip whose part is missing is skipped.
 */
import { useEffect, useState } from 'react'
import { L } from '@/lib/i18n/client'
import { trackTap } from '@/lib/perf/client'
import { TURN, useDialogTurn } from '@/hooks/use-dialog-turn'

const KEY = 'tn_home_tips_v1'
const TIPS = [
  { sel: '[data-tip="needs"]', en: 'Anything that needs you (a question, a payment, a rating) is here — nothing else to look for.', ar: 'أي حاجة محتاجاك (سؤال، دفع، تقييم) هتلاقيها هنا — مش محتاج تدوّر.' },
  { sel: '[data-tip="kids"]', en: "Your child's card: today, the next session, and a tap opens the details.", ar: 'ده كارت ابنك: النهارده إيه، الحصة الجاية، ودوسة بتفتح التفاصيل.' },
  { sel: 'a[href="/dashboard/fees"]', en: 'The money: invoices, the wallet and every receipt.', ar: 'هنا الفلوس: الفواتير والمحفظة وكل الإيصالات.' },
]
const RING = ['ring-4', 'ring-sky-400', 'ring-offset-2', 'rounded-2xl', 'relative', 'z-[61]', 'scroll-mt-20']

/** The visible element for a selector (the phone bar and the desktop menu both hold a money link). */
function visible(sel: string): HTMLElement | null {
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) if (el.offsetParent !== null) return el
  return null
}

export function FirstTimeTips({ ready }: { ready: boolean }) {
  const [step, setStep] = useState<number | null>(null)
  const [want, setWant] = useState(false)
  useEffect(() => {
    if (!ready) return
    try { if (localStorage.getItem(KEY)) return } catch { return }
    const t = setTimeout(() => setWant(true), 600) // after the page has painted
    return () => clearTimeout(t)
  }, [ready])
  // FB08 (22/12): the tips wait their turn like the tour (agreements → rules → late fees first). They were a dialog outside
  // the queue, so the late-fee reminder saw «another window» and hid itself for good. A window that comes later pauses them.
  const myTurn = useDialogTurn(TURN.TOUR, want)
  useEffect(() => { if (want && myTurn && step == null) setStep(0) }, [want, myTurn, step])

  // skip tips whose part is not on the page; outline the current one
  useEffect(() => {
    if (step == null || !myTurn) return
    if (step >= TIPS.length) { try { localStorage.setItem(KEY, '1') } catch { /* ignore */ } setWant(false); setStep(null); return }
    const el = visible(TIPS[step].sel)
    if (!el) { setStep(step + 1); return }
    // 9/12 screenshot: a smooth «center» scroll did not move a long section — put it at the top (under the header), at once
    const fixed = getComputedStyle(el).position === 'fixed' || !!el.closest('nav')
    if (!fixed) el.scrollIntoView({ block: 'start', behavior: 'auto' })
    el.classList.add(...RING)
    return () => el.classList.remove(...RING)
  }, [step, myTurn])

  if (!myTurn || step == null || step >= TIPS.length) return null
  const last = step === TIPS.length - 1
  const finish = (how: 'done' | 'skip' = 'skip') => { trackTap(`home:tips-${how}`); try { localStorage.setItem(KEY, '1') } catch { /* ignore */ } setWant(false); setStep(null) }
  return (
    <>
      <div className="fixed inset-0 z-[60] bg-slate-900/30" onClick={() => finish()} aria-hidden />
      <div role="dialog" aria-live="polite" data-testid="first-tips" data-turn={TURN.TOUR}
        className="fixed inset-x-3 bottom-24 z-[62] mx-auto max-w-md rounded-2xl bg-white p-4 shadow-xl">
        <p className="text-sm leading-relaxed text-slate-800">{L(TIPS[step].en, TIPS[step].ar)}</p>
        <div className="mt-3 flex items-center justify-between">
          <span className="text-xs text-slate-400">{step + 1} / {TIPS.length}</span>
          <div className="flex gap-2">
            {!last && <button type="button" onClick={() => finish()} className="min-h-10 rounded-xl px-3 text-sm text-slate-500">{L('Skip', 'تخطّي')}</button>}
            <button type="button" onClick={() => (last ? finish('done') : setStep(step + 1))} className="min-h-10 rounded-xl bg-[#1E7FA0] px-4 text-sm font-semibold text-white">
              {last ? L('Got it', 'فهمت') : L('Next', 'التالي')}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
