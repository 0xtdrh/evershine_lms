'use client'

/** S2402: photos from the partner's sessions (checked, with the families' consent, no names). Shows only when there are some. */
import { useQuery } from '@tanstack/react-query'
import { L } from '@/lib/i18n/client'
import { AlbumGrid, type AlbumPhoto } from '@/components/albums/AlbumGrid'
import { get } from './bits'

export function PartnerAlbum({ as }: { as: string | null }) {
  const { data } = useQuery({ queryKey: ['pp-album', as], queryFn: () => get<AlbumPhoto[]>('/api/partner-portal/album', as) })
  if (!data?.length) return null
  return (
    <section className="pp-no-print space-y-2 rounded-2xl border border-slate-200 bg-white p-3" data-testid="pp-album">
      <h3 className="text-sm font-bold text-slate-900">{L('Photos from your sessions', 'صور من حصصكم')}</h3>
      <p className="text-xs text-slate-500">{L('For your own follow-up. Do not publish them without the families’ agreement.', 'للمتابعة عندكم بس. ماتنشروهاش من غير موافقة الأهالي.')}</p>
      <AlbumGrid photos={data} />
    </section>
  )
}
