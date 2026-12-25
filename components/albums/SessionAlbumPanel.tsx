'use client'

/** S2402: the photos of one session inside the attendance screens — add one (./PhotoUpload), see what waits and what is shown. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Camera } from 'lucide-react'
import { PhotoCard, type TeamPhoto } from './PhotoCard'
import { PhotoUpload, type UploadState } from './PhotoUpload'

interface Data extends UploadState { on: boolean; canUpload: boolean; canCheck: boolean; photos: TeamPhoto[] }

export function SessionAlbumPanel({ groupId, date }: { groupId: string; date: string }) {
  const qc = useQueryClient(), base = `/api/albums/group/${groupId}`
  const { data: d } = useQuery({ queryKey: ['album', groupId, date], queryFn: () => fetchApi<Data>(`${base}?date=${date}`), enabled: !!groupId && !!date, retry: false })
  if (!d || !d.on || (!d.canUpload && !d.photos.length)) return null
  return (
    <Card data-testid="session-album">
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Camera className="h-5 w-5 text-sky-700" />{L('Photos of the session', 'صور الحصة')}</CardTitle><CardDescription>{L('Each family sees only the photos of its own child, and only if it agreed.', 'كل أهل بيشوفوا صور طفلهم بس، ولو كانوا موافقين.')}</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        {d.canUpload && <PhotoUpload base={base} date={date} d={d} onSent={() => void qc.invalidateQueries({ queryKey: ['album'] })} />}
        {d.photos.length > 0 && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{d.photos.map((p) => <PhotoCard key={p.id} p={p} manager={d.canCheck} mayHide={d.canUpload} />)}</div>}
      </CardContent>
    </Card>
  )
}
