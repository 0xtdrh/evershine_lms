'use client'

/** S2765: the company signature + stamp at the foot of a printed paper (chosen once on «Prints»). Nothing chosen, or a draft = nothing drawn. */
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'

type Foot = { signer: { nameAr: string; nameEn: string; titleAr: string; titleEn: string; image: string | null } | null; stamp: string | null } | null
export function PaperFoot({ paper, signed = true, small }: { paper: string; signed?: boolean; small?: boolean }) {
  const { data } = useQuery({ queryKey: ['paper-foot', paper], queryFn: () => fetchApi<Foot>(`/api/prints/foot?paper=${paper}`), enabled: signed, staleTime: 300_000, retry: false })
  if (!signed || !data) return null
  const h = small ? 'h-10' : 'h-16', s = data.signer
  return (
    <div className={`flex items-end justify-between gap-6 text-black [break-inside:avoid] ${small ? 'mt-3 text-[0.85em]' : 'mt-6 text-xs'}`} data-testid="paper-foot">
      {s ? <div className="text-center">
        {s.image && <img src={s.image} alt="" className={`mx-auto ${h} w-auto max-w-40 object-contain`} />}
        <p className="border-t border-gray-400 pt-1 font-semibold">{L(s.nameEn || s.nameAr, s.nameAr)}</p>
        {(s.titleAr || s.titleEn) && <p className="text-gray-600">{L(s.titleEn || s.titleAr, s.titleAr || s.titleEn)}</p>}
      </div> : <span />}
      {data.stamp && <img src={data.stamp} alt={L('Stamp', 'الختم')} className={`${small ? 'h-14' : 'h-24'} w-auto max-w-32 object-contain`} />}
    </div>
  )
}
