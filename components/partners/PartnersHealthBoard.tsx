'use client'

/** Partners B4 (staff): every partner's health at a glance (worst first) + the areas map (who is where, exclusivity, empty areas). */
import { useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, HeartPulse, MapPin } from 'lucide-react'
import { StatusPill } from '@/components/ui/status-pill'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { COLOUR_LABELS, type Colour, type Reason } from '@/lib/partners/health-rules'

interface Data {
  partners: { id: string; name: string; area: string | null; score: number; colour: Colour; reasons: Reason[]; activeGroups: number; attendancePct: number | null; contractDaysLeft: number | null }[]
  counts: Record<Colour, number>
  map: { rows: { area: string; partners: { id: string; name: string; exclusive: boolean }[]; clashes: { exclusive: string; other: string }[] }[]; empty: string[]; noArea: { id: string; name: string }[] }
}
const TONE: Record<Colour, 'good' | 'wait' | 'bad'> = { GREEN: 'good', YELLOW: 'wait', RED: 'bad' }

export function PartnersHealthBoard() {
  const { data: d } = useQuery({ queryKey: ['partners-health'], queryFn: () => fetchApi<Data>('/api/partners/health') })
  const [open, setOpen] = useState<'health' | 'map' | null>(null)
  if (!d || !d.partners.length) return null
  const attention = d.partners.filter((p) => p.colour !== 'GREEN')
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center gap-2 p-3 text-sm">
        <HeartPulse className="h-4 w-4 text-slate-500" />
        <b className="text-slate-900">{L('Partners health', 'صحة الشركاء')}</b>
        {(['RED', 'YELLOW', 'GREEN'] as Colour[]).map((c) => <StatusPill key={c} tone={TONE[c]}>{d.counts[c]} {L(COLOUR_LABELS[c].en, COLOUR_LABELS[c].ar)}</StatusPill>)}
        <span className="grow" />
        <button type="button" className="flex items-center gap-1 text-indigo-700" onClick={() => setOpen(open === 'health' ? null : 'health')}>{L('Who needs a look', 'مين محتاج متابعة')}<ChevronDown className={`h-4 w-4 transition ${open === 'health' ? 'rotate-180' : ''}`} /></button>
        <button type="button" className="flex items-center gap-1 text-indigo-700" onClick={() => setOpen(open === 'map' ? null : 'map')}><MapPin className="h-4 w-4" />{L('Areas', 'المناطق')}<ChevronDown className={`h-4 w-4 transition ${open === 'map' ? 'rotate-180' : ''}`} /></button>
      </div>
      {open === 'health' && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {attention.length === 0 && <li className="p-3 text-sm text-emerald-700">{L('Every partner is healthy.', 'كل الشركاء سُلام.')}</li>}
          {attention.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
              <StatusPill tone={TONE[p.colour]}>{p.score}</StatusPill>
              <Link href={`/dashboard/partners/${p.id}?tab=card`} className="font-semibold text-slate-900 hover:underline">{p.name}</Link>
              <span className="text-slate-600">{p.reasons.map((r) => L(r.en, r.ar)).join(' · ')}</span>
            </li>
          ))}
        </ul>
      )}
      {open === 'map' && (
        <div className="space-y-2 border-t border-slate-100 p-3 text-sm">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {d.map.rows.map((r) => (
              <div key={r.area} className={`rounded-lg border p-2 ${r.clashes.length ? 'border-rose-300 bg-rose-50' : r.partners.length ? 'border-slate-200' : 'border-dashed border-slate-300'}`}>
                <p className="font-semibold text-slate-900">{r.area}</p>
                {r.partners.length ? r.partners.map((p) => <p key={p.id} className="text-slate-700"><Link href={`/dashboard/partners/${p.id}`} className="hover:underline">{p.name}</Link>{p.exclusive && <b className="ms-1 text-xs text-indigo-700">{L('exclusive', 'حصري')}</b>}</p>) : <p className="text-xs text-slate-500">{L('Nobody yet — an open area', 'مفيش حد — منطقة فاضية')}</p>}
                {r.clashes.map((c, i) => <p key={i} className="mt-1 text-xs text-rose-700">{L(`«${c.exclusive}» is exclusive here, but «${c.other}» is the same kind`, `«${c.exclusive}» حصري هنا، و«${c.other}» من نفس النوع`)}</p>)}
              </div>
            ))}
          </div>
          {d.map.noArea.length > 0 && <p className="text-xs text-slate-500">{L('No area yet', 'لسه من غير منطقة')}: {d.map.noArea.map((p) => p.name).join('، ')}</p>}
        </div>
      )}
    </div>
  )
}
