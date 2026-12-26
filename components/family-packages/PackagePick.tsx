'use client'

/** S2744: the packages side by side in the family's words (booking, the desk, the partner page). No cost here, ever. */
import { Check } from 'lucide-react'
import { L } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import type { PackageOffer } from '@/lib/family-packages/engine'

export const TONE: Record<string, string> = {
  slate: 'border-slate-300 bg-slate-50', sky: 'border-sky-300 bg-sky-50', emerald: 'border-emerald-300 bg-emerald-50', amber: 'border-amber-300 bg-amber-50', violet: 'border-violet-300 bg-violet-50', rose: 'border-rose-300 bg-rose-50',
}
export interface Picked { id: string; plan: 'MONTH' | 'LEVEL' }
export const packageName = (p: { name: string; nameAr: string | null }) => L(p.name, p.nameAr || p.name)
/** what he pays first */
export const pickedPrice = (list: PackageOffer[], v: Picked | null) => { const p = list.find((x) => x.id === v?.id); return !p ? null : v!.plan === 'LEVEL' || p.monthly === null ? p.level : p.monthly }
const egp = (n: number) => <span className="whitespace-nowrap"><b dir="ltr">{n.toLocaleString('en-US')}</b> {L('EGP', 'ج.م')}</span>

export function PackagePick({ offers, value, onChange }: { offers: PackageOffer[]; value?: Picked | null; onChange?: (v: Picked) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2" role={onChange ? 'radiogroup' : undefined} aria-label={L('Package', 'الباقة')} data-testid="package-pick">
      {offers.map((p) => {
        const on = value?.id === p.id, first = p.monthly === null ? 'LEVEL' : 'MONTH'
        const chip = (plan: 'MONTH' | 'LEVEL', text: React.ReactNode) => (
          <button key={plan} type="button" role="radio" aria-checked={on && value?.plan === plan} disabled={p.full || !onChange} onClick={() => onChange?.({ id: p.id, plan })}
            className={`min-h-11 w-full rounded-xl border-2 px-3 text-start text-sm disabled:opacity-60 ${on && value?.plan === plan ? 'border-blue-600 bg-white font-semibold text-blue-800' : 'border-slate-200 bg-white text-slate-800'}`}>{text}</button>
        )
        return (
          <section key={p.id} className={`flex flex-col gap-2 rounded-2xl border-2 p-3 ${on ? 'border-blue-600 bg-blue-50' : TONE[p.color] ?? TONE.sky}`}>
            <h3 className="text-base font-bold text-slate-900">{packageName(p)}</h3>
            {(p.about || p.aboutAr) && <p className="text-xs text-slate-600">{L(p.about || p.aboutAr!, p.aboutAr || p.about!)}</p>}
            <ul className="flex-1 space-y-1 text-sm text-slate-800">{p.features.map((f) => <li key={f.key} className="flex gap-1.5"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden />{L(f.en, f.ar)}</li>)}</ul>
            {p.full && <p className="text-xs font-semibold text-amber-800">{L('Full in this group', 'اكتملت في الجروب ده')}</p>}
            <div className="space-y-1.5">
              {first === 'MONTH' && chip('MONTH', <>{egp(p.monthly!)} {L('a month', 'في الشهر')}</>)}
              {p.level !== null && chip('LEVEL', <>{egp(p.level)} {first === 'LEVEL' ? L('for the level', 'للمستوى') : L(`once for ${p.months} months`, `مرة واحدة لـ ${arCount(p.months, AR_NOUN.month)}`)}{first === 'MONTH' && !!p.levelPct && <span className="ms-1 text-xs text-emerald-700">{L(`${p.levelPct}% less`, `أقل ${p.levelPct}%`)}</span>}</>)}
            </div>
          </section>
        )
      })}
    </div>
  )
}
