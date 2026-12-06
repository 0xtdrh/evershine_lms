'use client'

/**
 * Registration د7 (6/12):
 * - S416 «step 2 of 3» + a progress bar (the three pills were cramped on phones).
 * - S424 Nova walks with the family: a pose per step + one short line (editable in register settings: nova1–nova4).
 *   Pictures = the brand poses, small webp in public/brand/nova. The pop motion stops when the device asks for less motion.
 */
import { L, useI18n } from '@/lib/i18n/client'

export type NovaPose = 'pointing' | 'thinking' | 'explaining' | 'celebrating' | 'oops'

/** Pure: which pose for which step (no fitting group in step 2 = «oops»). */
export const poseFor = (step: number, nothingFits = false): NovaPose =>
  step >= 4 ? 'celebrating' : step === 3 ? 'explaining' : step === 2 ? (nothingFits ? 'oops' : 'thinking') : 'pointing'

export function NovaSays({ pose, line }: { pose: NovaPose; line: string }) {
  return (
    <div className="flex items-end gap-3" aria-live="polite">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={pose} src={`/brand/nova/${pose}.webp`} alt="" width={64} height={76} className="h-[76px] w-16 shrink-0 object-contain motion-safe:animate-[tn-pop_.35s_ease-out_both]" />
      <p className="relative mb-2 flex-1 rounded-2xl rounded-es-sm border border-sky-200 bg-sky-50 px-3 py-2 text-sm font-medium text-sky-950">{line}</p>
    </div>
  )
}

export function StepHeader({ step, nothingFits, line }: { step: number; nothingFits?: boolean; line: string }) {
  useI18n()
  const names = [L('Who?', 'مين؟'), L('What and when?', 'إيه وإمتى؟'), L('Confirm', 'التأكيد')]
  return (
    <div className="space-y-3">
      {step < 4 && (
        <div className="space-y-1.5">
          <p className="flex items-baseline justify-between text-sm">
            <b className="text-slate-900">{L(`Step ${step} of 3`, `خطوة ${step} من 3`)} · {names[step - 1]}</b>
            {step < 3 && <span className="text-xs text-slate-500">{L('Next', 'الجاية')}: {names[step]}</span>}
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} aria-label={L('Registration steps', 'خطوات التسجيل')}>
            <div className="h-full rounded-full bg-indigo-600 transition-[width] duration-500" style={{ width: `${(step / 3) * 100}%` }} />
          </div>
        </div>
      )}
      <NovaSays pose={poseFor(step, nothingFits)} line={line} />
    </div>
  )
}
