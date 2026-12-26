'use client'

/** S2402: one photo for the team — who is in it, its state, and the manager's buttons. */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { shortDay } from '@/lib/dates/session-day'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { ImageOff } from 'lucide-react'
import { captionOf } from './AlbumGrid'

export interface TeamPhoto { id: string; groupId: string; group: string; date: string; url: string | null; video: boolean; caption: string | null; status: 'PENDING' | 'APPROVED' | 'HIDDEN'; hiddenWhy: string | null; noFaces: boolean; marketing: boolean; marketingOk: boolean; by: string; children: { id: string; name: string; agreed: boolean }[] }

export function PhotoCard({ p, manager, showGroup, mayHide }: { p: TeamPhoto; manager: boolean; showGroup?: boolean; mayHide?: boolean }) {
  const ar = useI18n().locale === 'ar', qc = useQueryClient()
  const [why, setWhy] = useState<string | null>(null)
  const act = useMutation({ mutationFn: (b: object) => fetchApi(`/api/albums/${p.id}`, { method: 'POST', body: JSON.stringify(b) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setWhy(null); void qc.invalidateQueries({ queryKey: ['album'] }); void qc.invalidateQueries({ queryKey: ['today-tasks'] }) }, onError: (e: Error) => { notify.error(e.message); void qc.invalidateQueries({ queryKey: ['album'] }) } })
  const refused = p.children.some((c) => !c.agreed)
  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white" data-testid="team-photo">
      {p.url && p.video ? <video src={p.url} controls playsInline preload="metadata" className="aspect-[4/3] w-full bg-black" /> : p.url ? <img src={p.url} alt={captionOf(p)} loading="lazy" className="aspect-[4/3] w-full bg-slate-100 object-contain" /> : <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-1 bg-slate-100 text-xs text-slate-500"><ImageOff className="h-6 w-6" />{L('The photo cannot be shown', 'الصورة مش بتظهر')}</div>}
      <div className="space-y-2 p-3 text-sm">
        {showGroup && <p className="text-xs text-slate-500">{shortDay(p.date, ar)} · {p.group} · {p.by}</p>}
        <div className="flex flex-wrap gap-1.5"><StatusPill tone={p.status === 'APPROVED' ? 'good' : p.status === 'PENDING' ? 'wait' : 'off'}>{p.status === 'APPROVED' ? L('Shown', 'ظاهرة') : p.status === 'PENDING' ? L('Waiting for a manager', 'مستنية المدير') : L('Hidden', 'مخفية')}</StatusPill>{p.marketing && <StatusPill tone="new">{L('For our page', 'لصفحتنا')}</StatusPill>}</div>
        {p.caption && <p dir="auto">{p.caption}</p>}
        <p className="text-xs text-slate-600">{p.noFaces ? L('No faces in it', 'مفيش وشوش فيها') : p.children.map((c) => c.name).join(ar ? '، ' : ', ')}</p>
        {p.hiddenWhy && <p className="text-xs text-slate-500">{L('Why: ', 'السبب: ')}{p.hiddenWhy}</p>}
        {refused && p.status !== 'HIDDEN' && <p className="rounded-lg bg-rose-50 p-2 text-xs text-rose-900">{L('A family in it does not agree: nobody outside sees it.', 'فيه أهل مش موافقين: محدش برّه بيشوفها.')}</p>}
        {why !== null ? (
          <div className="space-y-2"><Input className="h-11" autoFocus aria-label={L('Why hide it?', 'هتخفيها ليه؟')} placeholder={L('Why hide it?', 'هتخفيها ليه؟')} value={why} onChange={(e) => setWhy(e.target.value)} /><div className="flex gap-2"><Button className="h-11 flex-1" disabled={why.trim().length < 3 || act.isPending} onClick={() => act.mutate({ action: 'HIDE', why })}>{L('Hide it', 'اخفيها')}</Button><Button variant="outline" className="h-11" onClick={() => setWhy(null)}>{L('Cancel', 'إلغاء')}</Button></div></div>
        ) : (
          <div className="flex flex-wrap gap-2">
            {manager && p.status !== 'APPROVED' && <Button className="h-11 flex-1" disabled={refused || act.isPending} onClick={() => act.mutate({ action: 'APPROVE', seen: p.status })}>{L('Show it', 'اظهرها')}</Button>}
            {(manager || mayHide) && p.status !== 'HIDDEN' && <Button variant="outline" className="h-11 flex-1" onClick={() => setWhy('')}>{L('Hide', 'اخفي')}</Button>}
            {manager && p.status === 'APPROVED' && (p.marketingOk || p.marketing) && <Button variant="outline" className="h-11 flex-1" disabled={act.isPending} onClick={() => act.mutate({ action: 'MARKETING', on: !p.marketing })}>{p.marketing ? L('Not for our page', 'مش لصفحتنا') : L('For our page', 'لصفحتنا')}</Button>}
          </div>
        )}
      </div>
    </article>
  )
}
