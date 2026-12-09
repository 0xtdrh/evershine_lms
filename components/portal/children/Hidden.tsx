'use client'

import { Lock } from 'lucide-react'
import { L } from '@/lib/i18n/client'

/** S617 (9/12): a part the branch switched off for this parent (X13) — one quiet line instead of empty cards. */
export function Hidden() {
  return (
    <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-500" data-testid="part-hidden">
      <Lock className="h-3.5 w-3.5" aria-hidden /> {L('The branch closed this part for your account', 'الفرع قافل الجزء ده لحسابك')}
    </p>
  )
}
