'use client'
/** KITS STAGE 1: the card of one unit (scan screen + unit page): where now, condition, missing parts, the actions, history. */
import { L } from '@/lib/i18n/client'
import { UnitActions, condLabel, condTone, locLabel, moveLabel, when, type Place, type UnitDetail } from './shared'

export function UnitView({ unit, places, staff, onDone, short, scanned }: { unit: UnitDetail; places: Place[]; staff: { id: string; name: string }[]; onDone: () => void; short?: boolean; scanned?: boolean }) {
  const missing = unit.components.filter((c) => (unit.missing[c.partId] ?? 0) > 0)
  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-slate-200 p-3">
        <p className="font-mono text-lg font-bold">{unit.code}</p>
        <p className="text-sm">{L(unit.itemEn || unit.itemAr, unit.itemAr)}{unit.label && ` · ${unit.label}`}{unit.serial && ` · SN ${unit.serial}`}</p>
        <div className="mt-2 flex flex-wrap gap-1.5 text-sm">
          <span className="rounded bg-slate-100 px-2 py-0.5">{locLabel(unit.locType)}{unit.holderName && `: ${unit.holderName}`}</span>
          <span className="rounded bg-slate-100 px-2 py-0.5">{unit.campusName}{unit.shelf && ` · ${L('shelf', 'رف')} ${unit.shelf}`}</span>
          <span className={`rounded px-2 py-0.5 ${condTone(unit.condition)}`}>{condLabel(unit.condition)}</span>
          {unit.overdue && <span className="rounded bg-red-100 px-2 py-0.5 text-red-700">{L('Late to come back', 'متأخرة في الرجوع')}</span>}
          {unit.dueBackAt && !unit.overdue && <span className="rounded bg-slate-100 px-2 py-0.5">{L('Back by', 'ترجع')} {when(unit.dueBackAt)}</span>}
        </div>
        {missing.length ? <p className="mt-2 text-sm text-amber-700">{L('Missing', 'ناقص')}: {missing.map((c) => `${L(c.nameEn || c.nameAr, c.nameAr)} × ${unit.missing[c.partId]}`).join('، ')}</p> : null}
        {!short && <p className="mt-1 text-xs text-slate-500">{L(`Used in ${unit.sessionsUsed} session(s)`, `اتستخدمت في ${unit.sessionsUsed} حصة`)}{unit.nextMaintenanceAt && ` · ${L('next maintenance', 'الصيانة الجاية')} ${when(unit.nextMaintenanceAt)}`}</p>}
      </section>
      <UnitActions unit={unit} places={places} staff={staff} onDone={onDone} scanned={scanned} />
      {!short && unit.components.length ? (
        <section className="rounded-lg border border-slate-200 p-3 text-sm">
          <h3 className="mb-1 font-semibold">{L('Parts inside', 'القطع اللي جواها')}</h3>
          <ul className="grid grid-cols-2 gap-1">{unit.components.map((c) => <li key={c.partId}>{L(c.nameEn || c.nameAr, c.nameAr)} × {c.qty}</li>)}</ul>
        </section>
      ) : null}
      <section className="rounded-lg border border-slate-200 p-3 text-sm">
        <h3 className="mb-1 font-semibold">{L('History', 'التاريخ')}</h3>
        <ol className="space-y-1.5">{(short ? unit.history.slice(0, 3) : unit.history).map((m) => (
          <li key={m.id} className="border-s-2 border-slate-200 ps-2">
            <b>{moveLabel(m.kind)}</b> <span className="text-xs text-slate-500">{when(m.at)} · {m.by}</span>
            <span className="block text-xs text-slate-600">{[m.from && `${L('from', 'من')} ${m.from}`, m.to && `${L('to', 'إلى')} ${m.to}`, m.missing.length ? `${L('missing', 'ناقص')}: ${m.missing.map((x) => `${x.name} × ${x.qty}`).join('، ')}` : '', m.cost ? `${m.cost} ${L('EGP', 'ج.م')}` : '', m.note].filter(Boolean).join(' · ')}</span>
          </li>
        ))}</ol>
      </section>
    </div>
  )
}
