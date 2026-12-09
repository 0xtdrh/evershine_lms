'use client'

/**
 * Batch B (owner 5/12) — one invoice for the family: every open invoice of the children on one sheet with the instalment
 * parts and totals. Used by the staff page (/dashboard/family-invoice, with «take a payment») and the parent home (read).
 */
import { L, useI18n } from '@/lib/i18n/client'
import { PartsList, fmtDate } from './InstallmentsPanel'

export interface Sheet {
  family: { id: string; name: string; phone: string; children: { id: string; name: string; reg: string | null }[] }
  today: string
  totals: { open: number; late: number; thisWeek: number }
  invoices: { id: string; number: string; student: string; label: string; group: string | null; dueDate: string; total: number; paid: number; remaining: number; parts: Parameters<typeof PartsList>[0]['parts'] | null }[]
}
const egp = (n: number) => `${n.toLocaleString('en-US')} ${L('EGP', 'ج.م')}`

/** `payHref` (parent home «pay all», 9/12): a «Pay» button on each invoice that opens it (online / transfer proof / wallet). */
export function FamilySheet({ sheet, compact, payHref }: { sheet: Sheet; compact?: boolean; payHref?: (invoiceId: string) => string }) {
  useI18n()
  return (
    <div className="space-y-3" data-testid="family-sheet">
      <div className="grid grid-cols-3 gap-2 text-center">
        {[[L('All open', 'المطلوب كله'), sheet.totals.open, 'text-slate-900'], [L('Late', 'متأخر'), sheet.totals.late, sheet.totals.late ? 'text-rose-700' : 'text-slate-900'], [L('This week', 'الأسبوع ده'), sheet.totals.thisWeek, 'text-amber-700']].map(([k, v, c]) => (
          <div key={k as string} className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{k}</p><p className={`text-base font-bold ${c}`}>{egp(v as number)}</p></div>
        ))}
      </div>
      {!sheet.invoices.length ? <p className="py-6 text-center text-sm text-slate-500">{L('Nothing to pay — all clear.', 'مفيش حاجة مطلوبة — كله متدفع.')}</p> : sheet.invoices.map((i) => (
        <div key={i.id} className="rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <div className="flex flex-wrap items-baseline gap-2">
            <b className="text-slate-900">{i.student}</b>
            <span className="text-xs text-slate-500">{[i.group, i.label].filter(Boolean).join(' · ')}</span>
            <span className="ms-auto font-bold text-slate-900">{egp(i.remaining)}</span>
          </div>
          <p className="text-xs text-slate-500">{i.number} · {L('due', 'معاده')} {fmtDate(i.dueDate)}{i.paid > 0 ? ` · ${L('paid', 'اتدفع')} ${egp(i.paid)} ${L('of', 'من')} ${egp(i.total)}` : ''}</p>
          {i.parts && !compact && <div className="mt-2 rounded-xl bg-slate-50 px-3"><PartsList parts={i.parts} /></div>}
          {payHref && <a href={payHref(i.id)} className="mt-2 flex min-h-11 items-center justify-center rounded-xl bg-[#0B3A5B] text-sm font-semibold text-white">{L(`Pay ${i.student}'s fees`, `ادفع مصاريف ${i.student}`)}</a>}
        </div>
      ))}
    </div>
  )
}
