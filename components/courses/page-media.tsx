'use client'

/** Photos and videos of a course page: add many at once, order, cover, where each shows, and the parents' consent. They apply at once. */
import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { youtubeEmbed } from '@/lib/site/items'
import type { HubItem } from '@/lib/courses/hub-engine'
import type { CoursePageData } from '@/lib/site/course-page-store'
import { ArrowLeft, ArrowRight, ImagePlus, Link2, Loader2, Trash2 } from 'lucide-react'
import { field, Panel, soft } from './parts'

type Media = CoursePageData['media'][number]
const MAX_MB = { IMAGE: 10, VIDEO: 100 }
const isVideo = (url: string) => /\.(mp4|webm|mov|m4v)(\?|$)/i.test(url) || !!youtubeEmbed(url)

/** Straight from the browser to our storage with a signed ticket; the server never holds the file. */
async function send(file: File): Promise<string> {
  const t = await fetchApi<{ cloudName: string; apiKey: string; timestamp: number; signature: string; folder: string; allowedFormats: string }>('/api/upload?folder=course-media')
  const form = new FormData()
  for (const [k, v] of Object.entries({ file, api_key: t.apiKey, timestamp: String(t.timestamp), signature: t.signature, folder: t.folder, allowed_formats: t.allowedFormats })) form.append(k, v as string | Blob)
  const res = await fetch(`https://api.cloudinary.com/v1_1/${t.cloudName}/auto/upload`, { method: 'POST', body: form })
  const json = (await res.json().catch(() => null)) as { secure_url?: string; error?: { message?: string } } | null
  if (!res.ok || !json?.secure_url) throw new Error(json?.error?.message || L('The file did not upload', 'الملف ماترفعش'))
  return json.secure_url
}

export function PageMedia({ item, data, disabled }: { item: HubItem; data: CoursePageData; disabled: boolean }) {
  const qc = useQueryClient()
  const base = `/api/courses-hub/${item.kind}/${item.id}/media`
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ['course-page', item.id] }), qc.invalidateQueries({ queryKey: ['courses-hub'] })])
  const pick = useRef<HTMLInputElement>(null)
  const [progress, setProgress] = useState<{ done: number; all: number } | null>(null)
  const [link, setLink] = useState('')
  const fail = (e: Error) => notify.error(e.message)
  const add = (url: string) => fetchApi(base, { method: 'POST', body: JSON.stringify({ kind: isVideo(url) ? 'VIDEO' : 'IMAGE', url }) })
  const addLink = useMutation({ mutationFn: () => add(link.trim()), onSuccess: async () => { setLink(''); await refresh(); notify.success(L('Added', 'اتضاف')) }, onError: fail })
  const patch = useMutation({ mutationFn: ({ id, v }: { id: string; v: object }) => fetchApi(`${base}/${id}`, { method: 'PATCH', body: JSON.stringify(v) }), onSuccess: refresh, onError: fail })
  const remove = useMutation({ mutationFn: (id: string) => fetchApi(`${base}/${id}`, { method: 'DELETE' }), onSuccess: refresh, onError: fail })
  const reorder = useMutation({ mutationFn: (order: string[]) => fetchApi(base, { method: 'PUT', body: JSON.stringify({ order }) }), onSuccess: refresh, onError: fail })

  const upload = async (files: File[]) => {
    const ok = files.filter((f) => { const kind = f.type.startsWith('video/') ? 'VIDEO' : 'IMAGE'; const fits = f.size <= MAX_MB[kind] * 1024 * 1024; if (!fits) notify.error(L(`${f.name} is bigger than ${MAX_MB[kind]} MB`, `${f.name} أكبر من ${MAX_MB[kind]} ميجا`)); return fits })
    setProgress({ done: 0, all: ok.length })
    let sent = 0
    for (const f of ok) {
      try { await add(await send(f)); sent++ } catch (e) { notify.error(`${f.name}: ${(e as Error).message}`); if (!sent) break } // storage not ready = the first one already says so
      setProgress({ done: sent, all: ok.length })
    }
    setProgress(null)
    if (sent) notify.success(L(`${sent} added`, sent === 1 ? 'اتضافت' : `اتضاف ${sent}`))
    await refresh()
  }
  const move = (i: number, by: -1 | 1) => { const ids = data.media.map((m) => m.id); [ids[i], ids[i + by]] = [ids[i + by], ids[i]]; reorder.mutate(ids) }
  const busy = patch.isPending || remove.isPending || reorder.isPending

  return (
    <div className="space-y-4">
      {!disabled && (
        <Panel>
          <button type="button" disabled={!!progress} onClick={() => pick.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void upload([...e.dataTransfer.files]) }}
            className="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-4 text-center hover:border-indigo-400">
            {progress ? <><Loader2 className="h-7 w-7 animate-spin text-indigo-600" /><b className="text-slate-800">{L(`Uploading ${progress.done + 1} of ${progress.all}`, `بيرفع ${Math.min(progress.done + 1, progress.all)} من ${progress.all}`)}</b></>
              : <><ImagePlus className="h-7 w-7 text-indigo-600" /><b className="text-slate-800">{L('Add photos and videos', 'ضيف صور وفيديوهات')}</b><span className="text-xs text-slate-500">{L('Choose several at once. A photo up to 10 MB, a video up to 100 MB.', 'اختار أكتر من ملف مرة واحدة. الصورة لحد 10 ميجا والفيديو لحد 100 ميجا.')}</span></>}
          </button>
          <input ref={pick} type="file" multiple accept="image/*,video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => { void upload([...(e.target.files ?? [])]); e.target.value = '' }} />
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (link.trim()) addLink.mutate() }}>
            <input dir="ltr" maxLength={500} aria-label={L('Photo or YouTube link', 'لينك صورة أو يوتيوب')} placeholder={L('Or paste a YouTube / photo link', 'أو حط لينك يوتيوب أو صورة')} className={field} value={link} onChange={(e) => setLink(e.target.value)} />
            <button type="submit" className={soft} disabled={!link.trim() || addLink.isPending}><Link2 className="h-4 w-4" />{L('Add', 'ضيف')}</button>
          </form>
        </Panel>
      )}
      {!data.media.length && (data.oldImageUrl || data.oldVideoUrl) && (
        <Panel tone="todo"><p className="text-sm text-slate-800">{L('This course has an old photo or video link. Add it here to control it.', 'الكورس ده ليه لينك صورة أو فيديو قديم. ضيفه هنا علشان تتحكم فيه.')}</p>
          <button type="button" disabled={disabled} className={`${soft} mt-2`} onClick={async () => { try { for (const u of [data.oldImageUrl, data.oldVideoUrl]) if (u) await add(u); await refresh() } catch (e) { fail(e as Error) } }}>{L('Add it here', 'ضيفه هنا')}</button></Panel>
      )}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {data.media.map((m, i) => <MediaCard key={m.id} m={m} first={i === 0} last={i === data.media.length - 1} disabled={disabled || busy} move={(by) => move(i, by)} patch={(v) => patch.mutate({ id: m.id, v })}
          remove={async () => { if (await ask(L('Delete it from the course page? This cannot be undone.', 'تمسحها من صفحة الكورس؟ مش هتقدر ترجّعها.'))) remove.mutate(m.id) }} />)}
      </div>
    </div>
  )
}

function MediaCard({ m, first, last, disabled, move, patch, remove }: { m: Media; first: boolean; last: boolean; disabled: boolean; move: (by: -1 | 1) => void; patch: (v: object) => void; remove: () => void }) {
  const [title, setTitle] = useState(m.titleAr ?? '')
  const yt = m.kind === 'VIDEO' ? youtubeEmbed(m.url) : null
  const check = (on: boolean, label: string, v: object) => <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-700"><input type="checkbox" className="h-5 w-5" checked={on} disabled={disabled} onChange={() => patch(v)} />{label}</label>
  return (
    <article className={`overflow-hidden rounded-2xl border bg-white ${m.blocked ? 'border-amber-300' : 'border-slate-200'}`} data-testid="media-card">
      <div className="relative aspect-video bg-slate-100">
        {yt ? <iframe src={yt} title={title || 'video'} loading="lazy" className="h-full w-full" allowFullScreen /> : m.kind === 'VIDEO' ? <video src={m.url} controls preload="metadata" playsInline className="h-full w-full" />
          // eslint-disable-next-line @next/next/no-img-element
          : <img src={m.url} alt={title} className="h-full w-full object-cover" />}
        {m.isCover && <span className="absolute start-2 top-2 rounded-full bg-indigo-600 px-3 py-1 text-xs font-bold text-white">{L('Cover', 'الغلاف')}</span>}
      </div>
      <div className="space-y-1 p-3">
        <input maxLength={160} dir="rtl" disabled={disabled} aria-label={L('Words under it', 'الكلام اللي تحتها')} placeholder={L('Words under it (Arabic)', 'الكلام اللي تحتها')} className={field} value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => { if (title.trim() !== (m.titleAr ?? '')) patch({ titleAr: title.trim() || null }) }} />
        {check(m.forFamilies, L('Families see it', 'تظهر للأهالي'), { forFamilies: !m.forFamilies })}
        {check(m.forWebsite, L('On the website', 'تظهر في الموقع'), { forWebsite: !m.forWebsite })}
        {check(m.childFace, L("A child's face shows in it", 'فيها وش طفل'), { childFace: !m.childFace })}
        {m.childFace && check(!!m.consentAt, L('The parents agreed', 'أهله وافقوا'), { consent: !m.consentAt })}
        {m.blocked && <p className="rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-900">{L('Nobody sees it until the parents agree.', 'محدش هيشوفها لحد ما أهله يوافقوا.')}</p>}
        <div className="flex items-center justify-between pt-1">
          <span className="flex">
            <button type="button" aria-label={L('Earlier', 'قبلها')} disabled={disabled || first} onClick={() => move(-1)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"><ArrowRight className="h-4 w-4 ltr:rotate-180" /></button>
            <button type="button" aria-label={L('Later', 'بعدها')} disabled={disabled || last} onClick={() => move(1)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"><ArrowLeft className="h-4 w-4 ltr:rotate-180" /></button>
          </span>
          {m.kind === 'IMAGE' && !m.isCover && <button type="button" disabled={disabled} onClick={() => patch({ isCover: true })} className="min-h-11 px-2 text-sm font-bold text-indigo-700">{L('Make it the cover', 'خليها الغلاف')}</button>}
          <button type="button" aria-label={L('Delete', 'امسح')} disabled={disabled} onClick={remove} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50"><Trash2 className="h-4 w-4" /></button>
        </div>
      </div>
    </article>
  )
}
