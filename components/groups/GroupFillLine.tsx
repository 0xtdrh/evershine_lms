'use client'
/** S2465: under the group chosen at the desk: how many it will be, and how many it needs so it does not lose. No money. */
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'

export function GroupFillLine({ groupId, add }: { groupId: string; add: number }) {
  const { data: d } = useQuery({ queryKey: ['fill-line', groupId, add], queryFn: () => fetchApi<{ then: number; needs: number | null; flag: string }>(`/api/groups/${groupId}/fill-line?add=${add}`), retry: false, staleTime: 60_000 })
  if (!d?.needs) return null
  const ok = d.then >= d.needs
  return <p data-testid="fill-line" className={`rounded-xl px-3 py-2 text-sm font-semibold ${ok ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>{ok ? L(`With them the group is ${d.then}: it covers its costs ✓`, `كده الجروب يبقى ${d.then}: مغطّي مصاريفه ✓`) : L(`With them the group is ${d.then} of the ${d.needs} it needs`, `كده الجروب يبقى ${d.then} من ${d.needs} محتاجهم`)}</p>
}
