'use client'

/**
 * G1: the child's «نوفا» card — rank, the bar to the next rank, stars after the last one, latest badges. No ranking between
 * children (owner). A young child (≤ the setting, default 7) sees stars and pictures, no numbers (S1576). Nothing while off.
 */
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'

type Card = {
  young: boolean; rank: { key: string; nameAr: string; nameEn: string; color: string } | null; next: { nameAr: string; nameEn: string } | null
  progress: number; left: number | null; stars: number; legend: boolean; xp: number | null; coins: number | null
  badges: { key: string; nameAr: string; nameEn: string; icon: string }[]
}

export function NovaCard({ studentId }: { studentId?: string }) {
  const { data } = useQuery({ queryKey: ['nova-card', studentId ?? 'me'], queryFn: () => fetchApi<Card | null>(`/api/nova/card${studentId ? `?studentId=${studentId}` : ''}`), staleTime: 60_000, retry: false })
  if (!data) return null
  const c = data
  return (
    <section data-testid="nova-card" className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-white p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-slate-900">✨ {L('Nova', 'نوفا')}</p>
        {c.coins != null && !c.young && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800" dir="ltr">🪙 {c.coins}</span>}
      </div>
      {c.rank && (
        <p className="mt-2 text-lg font-extrabold" style={{ color: c.rank.color }} data-testid="nova-rank">
          {L(c.rank.nameEn, c.rank.nameAr)} {c.stars > 0 && '⭐'.repeat(Math.min(c.stars, 5))}{c.stars > 5 && ` ×${c.stars}`} {c.legend && L('· Nova legend', '· أسطورة نوفا')}
        </p>
      )}
      <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={c.progress} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${c.progress}%` }} />
      </div>
      {!c.young && c.left != null && (
        <p className="mt-1 text-xs text-slate-600">{c.next ? L(`${c.left} points to «${c.next.nameEn}»`, `فاضلك ${c.left} نقطة على «${c.next.nameAr}»`) : L(`${c.left} points to the next star`, `فاضلك ${c.left} نقطة على النجمة الجاية`)}</p>
      )}
      {c.badges.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" data-testid="nova-badges">
          {c.badges.map((b) => <li key={b.key} title={L(b.nameEn, b.nameAr)} className="flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-1 text-xs"><span aria-hidden>{b.icon}</span>{!c.young && L(b.nameEn, b.nameAr)}</li>)}
        </ul>
      )}
    </section>
  )
}
