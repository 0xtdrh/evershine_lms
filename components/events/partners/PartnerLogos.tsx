'use client'

/** S1232: «with» + the partners of an event, for families (the event page and the ticket). */
import { L } from '@/lib/i18n/client'

export interface ShownPartner { name: string; role: { en: string; ar: string } | null; logo: string | null }

export function PartnerLogos({ list, small }: { list?: ShownPartner[]; small?: boolean }) {
  if (!list?.length) return null
  return (
    <div className={small ? 'flex flex-wrap items-center gap-2 text-xs text-slate-600' : 'space-y-2 rounded-2xl border border-slate-200 p-3 text-sm'}>
      <p className={small ? '' : 'font-semibold text-slate-800'}>🤝 {L('Together with', 'بالتعاون مع')}</p>
      <div className="flex flex-wrap items-center gap-3">
        {list.map((p) => (
          <span key={p.name} className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.logo && <img src={p.logo} alt="" className={`keep-light rounded-lg bg-white object-contain ${small ? 'h-7 w-10' : 'h-14 w-20 p-1'}`} />}
            <span><b className="text-slate-800">{p.name}</b>{!small && p.role && <span className="block text-xs text-slate-500">{L(p.role.en, p.role.ar)}</span>}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
