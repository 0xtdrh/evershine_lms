'use client'

/**
 * S2402: the family's album of one child. S2666 (owner 25/12): the consent is part of the usage policy they accepted; there is no
 * switch here — a parent who wants to stop tells the branch.
 */
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Camera } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { ListEmpty } from '@/components/ui/list-empty'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { AlbumGrid, type AlbumPhoto } from './AlbumGrid'

interface Data { consent: { album: boolean; marketing: boolean; answered: boolean }; photos: AlbumPhoto[] }

export function ChildAlbum({ studentId, firstName }: { studentId: string; firstName: string }) {
  // the photo links live an hour: an open page asks for new ones before they end
  const q = useQuery({ queryKey: ['child-album', studentId], queryFn: () => fetchApi<Data>(`/api/guardian-portal/album?studentId=${studentId}`), retry: false, refetchInterval: 40 * 60_000 })
  if (q.isLoading) return <PageSkeleton variant="list" title={false} />
  if (!q.data) return <ListEmpty failed title={L('The album did not load', 'الألبوم ماحمّلش')} onRetry={() => q.refetch()} />
  const { consent, photos } = q.data
  return (
    <div className="space-y-4" data-testid="child-album">
      <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3.5" data-testid="photo-status">
        <Camera className={`mt-0.5 h-5 w-5 shrink-0 ${consent.album ? 'text-emerald-700' : 'text-slate-400'}`} aria-hidden />
        <div className="space-y-1">
          <p className="text-sm font-semibold text-slate-900">{consent.album
            ? consent.marketing ? L(`We take photos of ${firstName} and may publish them on our pages`, `بنصوّر ${firstName} في الحصة، وممكن ننشر الصور على صفحاتنا`) : L(`We take photos of ${firstName} for this album only`, `بنصوّر ${firstName} في الحصة للألبوم ده بس`)
            : L(`Photos of ${firstName} are off`, `تصوير ${firstName} مقفول`)}</p>
          <p className="text-xs text-slate-500">{consent.album
            ? <>{L('As in the ', 'زي ما في ')}<Link href="/policies" className="font-semibold text-indigo-700 underline">{L('terms you accepted', 'الشروط اللي وافقت عليها')}</Link>{L('. Want to stop? Tell your branch.', '. عايز توقف؟ بلّغ الفرع.')}</>
            : L('Want us to take photos? Tell your branch.', 'عايزنا نصوّره؟ بلّغ الفرع.')}</p>
        </div>
      </div>
      {photos.length ? <AlbumGrid photos={photos} /> : <ListEmpty compact title={consent.album ? L('No photos yet', 'لسه مفيش صور') : L('No photos while photos are off', 'مفيش صور طول ما التصوير مقفول')} />}
    </div>
  )
}
