'use client'

/**
 * Packages batch (S580): one package as the BODY reads it — what it gets, quantities, prices, discounts, total and the
 * payment schedule. Never our cost / floor / profit. Used by the public offer page (/pk/<token>) and the staff print page.
 */
import { L, useI18n } from '@/lib/i18n/client'
import { ITEM_KIND_LABELS, UNIT_LABELS, unitHasPeriods, type Instalment, type ItemKind, type Unit } from '@/lib/packages/rules'

export interface SheetPackage {
  id: string; number: string; title: string
  lines: { name: string; nameAr: string | null; kind: ItemKind; unit: Unit; qty: number; periods: number; unitPrice: number; total?: number }[]
  subtotal: number; discounts: { en: string; ar: string; pct: number | null; amount: number }[]; discount: number; total: number
  schedule: Instalment[]; startDate: string | null; endDate: string | null
}
export const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`
export const longDay = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' }) : '')

export function PackageSheet({ p, compact }: { p: SheetPackage; compact?: boolean }) {
  const { locale } = useI18n()
  const nm = (l: { name: string; nameAr: string | null }) => (locale === 'ar' && l.nameAr ? l.nameAr : l.name)
  const kinds = (['PROGRAMME', 'ADDON', 'SERVICE'] as const).filter((k) => p.lines.some((l) => l.kind === k))
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-lg font-bold text-slate-900">{p.title}</h2>
        <p className="text-xs text-slate-500"><span dir="ltr">{p.number}</span>{p.startDate && ` · ${longDay(p.startDate)}${p.endDate ? ` ← ${longDay(p.endDate)}` : ''}`}</p>
      </div>
      {kinds.map((k) => (
        <div key={k}>
          <p className="mb-1 text-xs font-bold uppercase tracking-wide text-indigo-700">{L(`${ITEM_KIND_LABELS[k].en}s`, k === 'PROGRAMME' ? 'البرامج' : k === 'ADDON' ? 'الإضافات' : 'الخدمات')}</p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {p.lines.filter((l) => l.kind === k).map((l, i) => (
              <li key={i} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{nm(l)}</p>
                  <p className="text-xs text-slate-500">
                    {l.qty} {L(UNIT_LABELS[l.unit].qtyEn.toLowerCase(), UNIT_LABELS[l.unit].qtyAr.replace('عدد ', ''))}
                    {unitHasPeriods(l.unit) && ` × ${l.periods} ${L((UNIT_LABELS[l.unit].periodEn ?? '').toLowerCase(), (UNIT_LABELS[l.unit].periodAr ?? '').replace('عدد ', ''))}`}
                    {!compact && ` × ${egp(l.unitPrice)} ${L(UNIT_LABELS[l.unit].en, UNIT_LABELS[l.unit].ar)}`}
                  </p>
                </div>
                <p className="shrink-0 font-semibold tabular-nums text-slate-900">{egp(l.total ?? l.qty * l.periods * l.unitPrice)}</p>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
        {p.discount > 0 && <p className="flex justify-between text-slate-600"><span>{L('Before discount', 'قبل الخصم')}</span><span className="tabular-nums">{egp(p.subtotal)}</span></p>}
        {p.discounts.map((d, i) => <p key={i} className="flex justify-between text-emerald-700"><span>{L(d.en, d.ar)}{d.pct != null && ` ${d.pct}%`}</span><span className="tabular-nums">− {egp(d.amount)}</span></p>)}
        <p className="flex justify-between text-base"><b>{L('Total', 'الإجمالي')}</b><b className="tabular-nums">{egp(p.total)}</b></p>
      </div>
      {p.schedule.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-wide text-indigo-700">{L('Payments', 'الدفعات')}</p>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {p.schedule.map((s, i) => <li key={i} className="flex justify-between gap-3 px-3 py-2 text-sm"><span>{L(`Payment ${i + 1}`, `الدفعة ${i + 1}`)} · {s.pct}% · {longDay(s.dueDate)}</span><b className="tabular-nums">{egp(s.amount)}</b></li>)}
          </ul>
        </div>
      )}
    </div>
  )
}
