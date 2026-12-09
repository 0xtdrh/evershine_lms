'use client'

/**
 * S598 (owner 9/12, parent piece 4): «bigger letters» one tap away for older parents — on «المزيد», not buried in
 * Settings → Appearance. Same saved choice as there (lib/ui/display-prefs.ts: this phone only, applied before paint).
 */
import { useEffect, useState } from 'react'
import { L } from '@/lib/i18n/client'
import { trackTap } from '@/lib/perf/client'
import { readDisplayPrefs, saveDisplayPrefs, type TextSize } from '@/lib/ui/display-prefs'

const SIZES: { key: TextSize; en: string; ar: string; cls: string }[] = [
  { key: 'normal', en: 'Normal', ar: 'عادي', cls: 'text-sm' },
  { key: 'large', en: 'Large', ar: 'كبير', cls: 'text-base' },
  { key: 'larger', en: 'Larger', ar: 'أكبر', cls: 'text-lg' },
]

export function TextSizeQuick() {
  const [text, setText] = useState<TextSize>('normal')
  useEffect(() => { setText(readDisplayPrefs().text) }, [])
  const pick = (t: TextSize) => { trackTap('more:text-size'); setText(t); saveDisplayPrefs({ ...readDisplayPrefs(), text: t }) }
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3" data-testid="text-size-quick">
      <p className="mb-2 text-sm font-semibold text-slate-800">{L('Letter size', 'حجم الخط')}</p>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={L('Letter size', 'حجم الخط')}>
        {SIZES.map((s) => (
          <button key={s.key} type="button" role="radio" aria-checked={text === s.key} onClick={() => pick(s.key)}
            className={`min-h-12 rounded-xl border font-semibold ${s.cls} ${text === s.key ? 'border-[#1E7FA0] bg-sky-50 text-[#14607A]' : 'border-slate-200 bg-white text-slate-700'}`}>
            {L(s.en, s.ar)}
          </button>
        ))}
      </div>
    </div>
  )
}
