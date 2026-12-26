'use client'

/**
 * S2765 + S2794: what goes at the foot of a printed paper — one or two signatures, the stamp and a line of text, as chosen for THIS paper
 * on «Prints». Nothing chosen, or a draft = nothing drawn. Whoever may change it sees «customise this paper» here (never printed).
 */
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { SlidersHorizontal } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import type { PaperSet } from '@/lib/prints/rules'

export type FootPerson = { nameAr: string; nameEn: string; titleAr: string; titleEn: string; image: string | null }
export type Foot = { signer: FootPerson | null; signer2: FootPerson | null; stamp: string | null } & Pick<PaperSet, 'size' | 'place' | 'noteAr' | 'noteEn'>
const HEIGHT = { S: ['h-8', 'h-10', 'h-12', 'h-16'], M: ['h-10', 'h-16', 'h-14', 'h-24'], L: ['h-12', 'h-24', 'h-16', 'h-32'] } as const

/** The drawing itself; the customise window shows the same one, so what is seen is what prints. */
export function FootView({ foot, small }: { foot: Foot; small?: boolean }) {
  const [sigS, sigL, stS, stL] = HEIGHT[foot.size], people = [foot.signer, foot.signer2].filter((x): x is FootPerson => !!x), note = L(foot.noteEn || foot.noteAr, foot.noteAr || foot.noteEn)
  const row = foot.place === 'CENTER' ? 'justify-center' : foot.place === 'END' ? 'flex-row-reverse justify-between' : 'justify-between'
  return (
    <div className={`text-black [break-inside:avoid] ${small ? 'mt-3 text-[0.85em]' : 'mt-6 text-xs'}`} data-testid="paper-foot">
      {(people.length > 0 || foot.stamp) && (
        <div className={`flex items-end gap-6 ${row}`}>
          {people.length > 0 ? <div className={`flex items-end ${small ? 'gap-3' : 'gap-8'}`}>{people.map((s, i) => (
            <div key={i} className="text-center">
              {s.image && <img src={s.image} alt="" className={`mx-auto ${small ? sigS : sigL} w-auto max-w-40 object-contain`} />}
              <p className="border-t border-gray-400 pt-1 font-semibold">{L(s.nameEn || s.nameAr, s.nameAr)}</p>
              {(s.titleAr || s.titleEn) && <p className="text-gray-600">{L(s.titleEn || s.titleAr, s.titleAr || s.titleEn)}</p>}
            </div>
          ))}</div> : foot.place !== 'CENTER' && <span />}
          {foot.stamp && <img src={foot.stamp} alt={L('Stamp', 'الختم')} className={`${small ? stS : stL} w-auto max-w-32 object-contain`} />}
        </div>
      )}
      {note && <p className="mt-2 whitespace-pre-line text-center text-gray-600">{note}</p>}
    </div>
  )
}

export function PaperFoot({ paper, signed = true, small }: { paper: string; signed?: boolean; small?: boolean }) {
  const { can } = useMyPermissions()
  const { data } = useQuery({ queryKey: ['paper-foot', paper], queryFn: () => fetchApi<Foot | null>(`/api/prints/foot?paper=${paper}`), enabled: signed, staleTime: 300_000, retry: false })
  return (
    <>
      {signed && data && <FootView foot={data} small={small} />}
      {can('platform_settings', 'update') && (
        <p className="mt-3 text-center print:hidden" data-html2canvas-ignore><Link href={`/dashboard/prints?paper=${paper}`} className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-indigo-700"><SlidersHorizontal className="h-4 w-4" />{L('Customise this paper', 'خصّص الورقة دي')}</Link></p>
      )}
    </>
  )
}
