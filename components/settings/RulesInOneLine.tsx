'use client'

/** S1014: the four rule kinds in one line each, on top of the settings centre (Super Admin / Admin). */

import Link from 'next/link'
import { L, useI18n } from '@/lib/i18n/client'
import type { RuleLine } from '@/lib/settings/rules-summary'
import { ChevronLeft, ChevronRight, ListChecks } from 'lucide-react'

const NAME: Record<RuleLine['kind'], [string, string]> = {
  groups: ['Groups', 'الجروبات'], refunds: ['Refunds', 'الاسترداد'], excuses: ['Absence excuses', 'أعذار الغياب'], booking: ['Booking', 'الحجز'],
}

export function RulesInOneLine({ lines }: { lines: RuleLine[] }) {
  const ar = useI18n().locale === 'ar'
  const Arrow = ar ? ChevronLeft : ChevronRight
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4" data-testid="rules-one-line">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700"><ListChecks className="h-4 w-4 text-indigo-600" />{L('The rules in one line', 'القواعد في سطر واحد')}</h2>
      <ul className="divide-y divide-slate-100">
        {lines.map((l) => (
          <li key={l.kind}>
            <Link href={l.href} className="flex items-center gap-3 py-2 text-sm hover:bg-slate-50">
              <span className="w-28 shrink-0 font-semibold text-slate-800">{L(...NAME[l.kind])}</span>
              <span className="min-w-0 flex-1 text-slate-600">
                {ar ? l.ar : l.en}
                <span className="block text-[11px] text-slate-400">
                  {l.set ? L('Company rule', 'قاعدة على الشركة') : L('No rule — the default', 'من غير قاعدة — الأساسي')}
                  {l.extra > 0 ? ` · ${L(`+ ${l.extra} narrower`, `+ ${l.extra} ${l.extra === 1 ? 'قاعدة أدق' : 'قواعد أدق'}`)}` : ''}
                </span>
              </span>
              <Arrow className="h-4 w-4 shrink-0 text-slate-400" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
