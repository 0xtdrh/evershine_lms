'use client'

/**
 * Item 7 (owner 30/11 «ابنيها على الكيت وصوّرها والمدرب يوافق»): the «build it» stop inside the video card.
 * The student takes / picks a photo of the build (made smaller here: ≤ 1280 px, JPEG ≤ ~550 KB), sends it, and goes on;
 * the instructor approves it later (the points count then) or asks for a new photo.
 */
import { useState } from 'react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Camera, CheckCircle2, Hourglass, Loader2, RotateCcw } from 'lucide-react'

export type BuildState = { id: string; itemId: string; status: string; note: string | null }

/** A picture made small enough to send (keeps the look, drops the size). */
export async function shrinkPhoto(file: File, maxSide = 1280, maxBytes = 550 * 1024): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = url })
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    for (const q of [0.82, 0.7, 0.58, 0.46, 0.36]) {
      const d = c.toDataURL('image/jpeg', q)
      if (d.length * 0.75 <= maxBytes) return d
    }
    throw new Error(L('The photo is too big — try again closer to the build', 'الصورة كبيرة — صوّر تاني أقرب للبنا'))
  } finally { URL.revokeObjectURL(url) }
}

export function BuildStop({ itemId, blockId, groupId, student, state, onSent, onGoOn }: {
  itemId: string; blockId: string; groupId?: string | null; student: boolean; state: BuildState | null
  onSent: (s: BuildState) => void; onGoOn: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState<string | null>(null)
  if (!student) return (
    <div className="space-y-2">
      <p className="rounded-lg bg-slate-50 p-2 text-sm text-slate-600">{L('Here the student builds it on the kit and sends a photo; the instructor approves it.', 'هنا الطالب بيبني على الكيت ويبعت صورة، والمدرب بيوافق عليها.')}</p>
      <button type="button" onClick={onGoOn} className="flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 text-sm font-semibold text-white">{L('Go on', 'كمّل')}</button>
    </div>
  )
  const pickFile = async (f: File | undefined) => {
    if (!f) return
    try { setPreview(await shrinkPhoto(f)) } catch (e) { notify.error((e as Error).message) }
  }
  const send = async () => {
    if (!preview || !groupId) return
    setBusy(true)
    try {
      const r = await fetchApi<{ photoId: string; status: string }>('/api/videos/interactive/build', { method: 'POST', body: JSON.stringify({ groupId, blockId, itemId, dataUrl: preview }) })
      notify.success(L('Sent — your instructor will look at it', 'اتبعتت — المدرب هيشوفها'))
      onSent({ id: r.photoId, itemId, status: 'PENDING', note: null })
      setPreview(null)
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  if (state?.status === 'APPROVED') return (
    <div className="space-y-2"><p className="flex items-center gap-1 rounded-lg bg-emerald-50 p-2 text-sm font-semibold text-emerald-700"><CheckCircle2 className="h-5 w-5" />{L('Your instructor approved this build!', 'المدرب وافق على البنا ده!')}</p>
      <button type="button" onClick={onGoOn} className="flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 text-sm font-semibold text-white">{L('Go on', 'كمّل')}</button></div>
  )
  if (state?.status === 'PENDING' && !preview) return (
    <div className="space-y-2"><p className="flex items-center gap-1 rounded-lg bg-sky-50 p-2 text-sm font-semibold text-sky-700"><Hourglass className="h-5 w-5" />{L('Photo sent — waiting for your instructor.', 'الصورة اتبعتت — مستنية المدرب.')}</p>
      <button type="button" onClick={onGoOn} className="flex min-h-11 w-full items-center justify-center rounded-lg bg-indigo-600 text-sm font-semibold text-white">{L('Go on', 'كمّل')}</button></div>
  )
  return (
    <div className="space-y-2">
      {state?.status === 'REDO' && <p className="flex items-start gap-1 rounded-lg bg-amber-50 p-2 text-sm text-amber-900"><RotateCcw className="mt-0.5 h-4 w-4 shrink-0" />{L('Your instructor asks for a new photo', 'المدرب طالب صورة جديدة')}{state.note ? `: ${state.note}` : '.'}</p>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {preview && <img src={preview} alt="" className="max-h-[35dvh] w-full rounded-lg object-contain" />}
      <label className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-indigo-300 bg-indigo-50 text-sm font-semibold text-indigo-700">
        <Camera className="h-5 w-5" />{preview ? L('Take another photo', 'صوّر تاني') : L('Take a photo of your build', 'صوّر البنا بتاعك')}
        <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void pickFile(e.target.files?.[0])} />
      </label>
      <p className="text-xs text-slate-500">📸 {L('Photograph the kit only — no faces.', 'صوّر الكيت بس — من غير وشوش.')}</p>
      <button type="button" disabled={!preview || busy} onClick={() => void send()} className="flex min-h-11 w-full items-center justify-center gap-1 rounded-lg bg-indigo-600 text-sm font-semibold text-white disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{L('Send to my instructor', 'ابعتها للمدرب')}</button>
    </div>
  )
}
