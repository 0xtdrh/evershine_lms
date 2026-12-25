'use client'

/** S2402: photos from the partner's sessions (checked, with the families' consent, no names). Shows only when there are some. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { L, useI18n } from '@/lib/i18n/client'
import { AlbumGrid, type AlbumPhoto } from '@/components/albums/AlbumGrid'
import { PhotoUpload, type UploadState } from '@/components/albums/PhotoUpload'
import { dayText, get } from './bits'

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

interface ClassAlbum extends UploadState { on: boolean; dates: string[]; date: string | null; shown: number; waiting: number }
/** S2493: on a class's page — the class teacher adds photos of one of the last sessions; TechNova checks them first. */
export function PartnerClassAlbum({ as, groupId }: { as: string | null; groupId: string }) {
  const { locale } = useI18n(), qc = useQueryClient(), base = `/api/partner-portal/album/${groupId}`
  const [day, setDay] = useState('')
  const { data: d } = useQuery({ queryKey: ['pp-class-album', groupId, day], queryFn: () => get<ClassAlbum>(`${base}${day ? `?date=${day}` : ''}`, null), enabled: !as, retry: false })
  if (as || !d?.on || !d.date) return null
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3" data-testid="pp-class-album">
      <h3 className="text-sm font-bold text-slate-900">{L('Photos of the session', 'صور الحصة')}</h3>
      <div className="flex gap-2 overflow-x-auto pb-1">{d.dates.map((x) => <button key={x} type="button" aria-pressed={d.date === x} onClick={() => setDay(x)} className={`min-h-11 shrink-0 rounded-full border px-4 text-sm ${d.date === x ? 'border-blue-600 bg-blue-50 font-semibold text-blue-900' : 'border-slate-200 text-slate-700'}`}>{dayText(x, locale)}</button>)}</div>
      {d.shown + d.waiting > 0 && <p className="text-xs text-slate-500">{L(`${d.shown} shown, ${d.waiting} being checked`, `${d.shown} ظاهرة، ${d.waiting} بتتراجع`)}</p>}
      <PhotoUpload base={base} date={d.date} d={d} onSent={() => void qc.invalidateQueries({ queryKey: ['pp-class-album', groupId] })} />
      <p className="text-xs text-slate-500">{L('TechNova looks at each photo before anybody sees it.', 'TechNova بتبص على كل صورة قبل ما حد يشوفها.')}</p>
    </section>
  )
}
