'use client'

/** S2402: the family's album of one child — their answer about photos, then only the photos this child is in. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { ListEmpty } from '@/components/ui/list-empty'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { AlbumGrid, type AlbumPhoto } from './AlbumGrid'
import { ConsentSwitches, type ConsentValue } from './ConsentSwitches'

interface Data { consent: ConsentValue & { answered: boolean }; photos: AlbumPhoto[] }

export function ChildAlbum({ studentId, firstName }: { studentId: string; firstName: string }) {
  const qc = useQueryClient(), key = ['child-album', studentId], url = `/api/guardian-portal/album?studentId=${studentId}`
  const q = useQuery({ queryKey: key, queryFn: () => fetchApi<Data>(url), retry: false })
  const save = useMutation({ mutationFn: (v: ConsentValue) => fetchApi(url, { method: 'PUT', body: JSON.stringify(v) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); void qc.invalidateQueries({ queryKey: key }) }, onError: (e: Error) => notify.error(e.message) })
  if (q.isLoading) return <PageSkeleton variant="list" title={false} />
  if (!q.data) return <ListEmpty failed title={L('The album did not load', 'الألبوم ماحمّلش')} onRetry={() => q.refetch()} />
  const { consent, photos } = q.data
  return (
    <div className="space-y-4" data-testid="child-album">
      <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-1.5">
        {!consent.answered && <p className="pt-2 text-sm font-semibold text-slate-900">{L(`May we take photos of ${firstName} in the session?`, `نصوّر ${firstName} في الحصة؟`)}</p>}
        <ConsentSwitches value={consent} busy={save.isPending} onChange={(v) => save.mutate(v)} />
        <p className="pb-2 text-xs text-slate-500">{L('Change it any time: switching it off hides the photos at once.', 'غيّرها في أي وقت: لو قفلتها الصور بتختفي على طول.')}</p>
      </div>
      {photos.length ? <AlbumGrid photos={photos} /> : <ListEmpty compact title={consent.album ? L('No photos yet', 'لسه مفيش صور') : L('No photos without your yes', 'مفيش صور من غير موافقتك')} />}
    </div>
  )
}
