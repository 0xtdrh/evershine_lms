'use client'

/** S1917: the library of the games tool — ready icons, our own pictures (made smaller here before sending) and a voice recorded in the browser. */
import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Mic, Square, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { ask } from '@/components/ui/confirm-dialog'
import { ICON_SETS } from '@/lib/daily/media-rules'
import { mediaUrl } from '../Sym'

type Item = { id: string; name: string }
const send = (kind: 'IMAGE' | 'VOICE', file: Blob, name: string) => fetchApi<Item>(`/api/daily/media?kind=${kind}&name=${encodeURIComponent(name)}`, { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' } })

/** 512 px at most, WEBP: a small clean picture whatever the phone gave */
async function small(file: File): Promise<Blob> {
  const img = await createImageBitmap(file)
  const k = Math.min(1, 512 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k))
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error(L('Could not read the picture', 'ماعرفناش نقرا الصورة')))), 'image/webp', 0.85))
}

/** pictures: `onPick('img:<id>' or an emoji)`; `onlyPictures` = the task's own picture (no emoji) */
export function PicturePicker({ onPick, onlyPictures }: { onPick: (s: string) => void; onlyPictures?: boolean }) {
  const qc = useQueryClient()
  const [set, setSet] = useState(onlyPictures ? 'mine' : ICON_SETS[0].key)
  const input = useRef<HTMLInputElement>(null)
  const { data } = useQuery({ queryKey: ['daily-media', 'IMAGE'], queryFn: () => fetchApi<Item[]>('/api/daily/media?kind=IMAGE'), enabled: set === 'mine' })
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['daily-media'] }) }
  const up = useMutation({ mutationFn: async (f: File) => send('IMAGE', await small(f), f.name.replace(/\.\w+$/, '')), onSuccess: (m) => { refresh(); onPick(`img:${m.id}`) }, onError: (e: Error) => notify.error(e.message) })
  const del = useMutation({ mutationFn: (id: string) => fetchApi(`/api/daily/media/${id}`, { method: 'DELETE' }), onSuccess: refresh, onError: (e: Error) => notify.error(e.message) })
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-2" data-testid="picture-picker">
      <div className="flex gap-1 overflow-x-auto pb-1 text-xs">
        {!onlyPictures && ICON_SETS.map((s) => <button key={s.key} type="button" onClick={() => setSet(s.key)} className={`min-h-9 shrink-0 rounded-full border px-3 ${set === s.key ? 'bg-slate-900 text-white' : 'bg-white'}`}>{L(s.en, s.ar)}</button>)}
        <button type="button" onClick={() => setSet('mine')} className={`min-h-9 shrink-0 rounded-full border px-3 ${set === 'mine' ? 'bg-slate-900 text-white' : 'bg-white'}`} data-testid="pictures-mine">🖼️ {L('Our pictures', 'صورنا')}</button>
      </div>
      {set !== 'mine' ? (
        <div className="grid grid-cols-8 gap-1">{ICON_SETS.find((s) => s.key === set)!.icons.map((i) => <button key={i} type="button" onClick={() => onPick(i)} className="flex aspect-square items-center justify-center rounded-lg text-2xl hover:bg-slate-100">{i}</button>)}</div>
      ) : (
        <div className="space-y-2">
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) up.mutate(f) }} data-testid="picture-file" />
          <button type="button" disabled={up.isPending} onClick={() => input.current?.click()} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-dashed text-sm"><ImagePlus className="h-4 w-4" />{up.isPending ? L('Uploading…', 'بيترفع…') : L('Add a picture', 'ضيف صورة')}</button>
          <p className="text-[11px] text-slate-500">{L('Drawings and things only — never a photo of a child: anyone with the game can see it.', 'رسومات وحاجات بس — ممنوع صورة طفل: أي حد فاتح اللعبة بيشوفها.')}</p>
          <div className="grid grid-cols-4 gap-2">{(data ?? []).map((m) => (
            <div key={m.id} className="relative rounded-xl border bg-white p-1">
              <button type="button" onClick={() => onPick(`img:${m.id}`)} title={m.name} className="block w-full">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={mediaUrl(m.id)} alt={m.name} className="aspect-square w-full object-contain" /></button>
              <button type="button" aria-label={L(`Delete ${m.name}`, `امسح ${m.name}`)} onClick={async () => { if (await ask(L('Delete this picture?', 'تمسح الصورة دي؟'))) del.mutate(m.id) }} className="absolute end-0 top-0 rounded-full bg-white p-1.5 text-rose-600 shadow"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>))}</div>
        </div>
      )}
    </div>
  )
}

/** the task read aloud for children who cannot read yet: recorded here (a minute at most) */
export function VoiceRecorder({ voiceId, onChange }: { voiceId: string | null; onChange: (id: string | null) => void }) {
  const [rec, setRec] = useState<MediaRecorder | null>(null)
  const [busy, setBusy] = useState(false)
  const start = async () => {
    if (rec) { rec.stop(); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const r = new MediaRecorder(stream), chunks: Blob[] = []
      r.ondataavailable = (e) => chunks.push(e.data)
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop()); setRec(null); setBusy(true)
        try { onChange((await send('VOICE', new Blob(chunks, { type: r.mimeType || 'audio/webm' }), L('Voice', 'صوت'))).id) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
      }
      r.start(); setRec(r)
      setTimeout(() => { if (r.state === 'recording') r.stop() }, 60_000)
    } catch { notify.error(L('The microphone is not available — allow it in the browser', 'المايك مش متاح — اسمح بيه في المتصفح')) }
  }
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="voice-recorder">
      <button type="button" disabled={busy} onClick={start} className={`flex min-h-11 items-center gap-2 rounded-xl border px-4 text-sm ${rec ? 'border-rose-400 bg-rose-50 text-rose-700' : ''}`}>{rec ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}{busy ? L('Saving…', 'بيتحفظ…') : rec ? L('Stop', 'وقّف') : voiceId ? L('Record again', 'سجّل تاني') : L('Record the question', 'سجّل السؤال بصوتك')}</button>
      {voiceId && !rec && <><audio controls src={mediaUrl(voiceId)} className="h-10 max-w-[220px]" /><button type="button" onClick={() => onChange(null)} className="min-h-11 px-2 text-sm text-rose-700">{L('Remove', 'شيله')}</button></>}
    </div>
  )
}
