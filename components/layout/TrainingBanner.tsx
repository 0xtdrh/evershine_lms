/**
 * S1009 (owner 15/12): the TRAINING copy (env TRAINING_MODE=1 on the host) says so on every page, so nobody types a real
 * family / real money into it. Server component, no script; it never catches a tap (pointer-events: none).
 */
import { TrainingNoteButton } from './TrainingNoteButton'

export function TrainingBanner() {
  if (process.env.TRAINING_MODE !== '1') return null
  return (
    <>
    <TrainingNoteButton />
    <div className="keep-light pointer-events-none fixed inset-x-0 top-0 z-[300] flex justify-center print:hidden" data-testid="training-banner">
      <span className="rounded-b-xl bg-amber-400/95 px-3 py-0.5 text-[11px] font-bold text-amber-950 shadow">🧪 نسخة تدريب — مفيش حاجة هنا حقيقية · Training copy</span>
    </div>
    </>
  )
}
