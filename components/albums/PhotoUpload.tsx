'use client'

/** S2402 / S2493: add one photo — choose it, choose who is in it, send. The same form for our instructors and a partner's class teacher. */
import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MAX_MB, VIDEO_MB, VIDEO_SECONDS } from '@/lib/albums/rules'
import { Camera } from 'lucide-react'

interface Sign { timestamp: number; signature: string; cloudName: string; apiKey: string; folder: string; allowedFormats: string; type: string }
/** the length of a video before it is sent (0 when the phone cannot tell: the server checks again) */
const secondsOf = (f: File) => new Promise<number>((done) => {
  const u = URL.createObjectURL(f), v = document.createElement('video'), end = (n: number) => { URL.revokeObjectURL(u); done(n) }
  v.preload = 'metadata'; v.onloadedmetadata = () => end(Number.isFinite(v.duration) ? v.duration : 0); v.onerror = () => end(0); v.src = u
})

export interface UploadState { ready: boolean; perSession: number; left: number; children: { id: string; name: string; agreed: boolean }[] }

export function PhotoUpload({ base, date, d, onSent }: { base: string; date: string; d: UploadState; onSent: () => void }) {
  const [file, setFile] = useState<File | null>(null)
  const [look, setLook] = useState('')
  const [ids, setIds] = useState<string[]>([])
  const [noFaces, setNoFaces] = useState(false)
  const [all, setAll] = useState(false)
  const [caption, setCaption] = useState('')
  const clear = () => { setFile(null); setIds([]); setNoFaces(false); setAll(false); setCaption('') }
  useEffect(() => { if (!file) { setLook(''); return } const u = URL.createObjectURL(file); setLook(u); return () => URL.revokeObjectURL(u) }, [file])
  useEffect(clear, [base, date])
  const send = useMutation({
    mutationFn: async () => {
      const s = await fetchApi<Sign>(base, { method: 'POST', body: JSON.stringify({ action: 'sign', date }) })
      const fd = new FormData()
      fd.append('file', file!); fd.append('api_key', s.apiKey); fd.append('timestamp', String(s.timestamp)); fd.append('signature', s.signature); fd.append('folder', s.folder); fd.append('allowed_formats', s.allowedFormats); fd.append('type', s.type)
      const res = await fetch(`https://api.cloudinary.com/v1_1/${s.cloudName}/auto/upload`, { method: 'POST', body: fd }).catch(() => null)
      const j = await res?.json().catch(() => null)
      if (!res?.ok || !j?.public_id) throw new Error(L('It was not uploaded. Try again.', 'ماترفعتش. جرّب تاني.'))
      return fetchApi<{ status: string }>(base, { method: 'POST', body: JSON.stringify({ date, media: { publicId: j.public_id, resourceType: j.resource_type, format: j.format, bytes: j.bytes, duration: j.duration }, caption: caption || null, studentIds: ids, noFaces, allTagged: true }) })
    },
    onSuccess: (r) => { notify.success(r.status === 'APPROVED' ? L('It is in the album', 'نزلت في الألبوم') : L('Sent to the manager to check', 'راحت للمدير يراجعها')); clear(); onSent() },
    onError: (e: Error) => notify.error(e.message),
  })
  const video = !!file?.type.startsWith('video/')
  const pick = async (f: File | undefined) => {
    if (!f) return
    const v = f.type.startsWith('video/')
    if ((!v && !f.type.startsWith('image/')) || f.size > (v ? VIDEO_MB : MAX_MB) * 1024 * 1024) { notify.error(L(`A photo of ${MAX_MB} MB or a video of ${VIDEO_MB} MB at most`, `صورة ${MAX_MB} ميجا أو فيديو ${VIDEO_MB} ميجا بالكتير`)); return }
    if (v && (await secondsOf(f)) > VIDEO_SECONDS) { notify.error(L(`A video of ${VIDEO_SECONDS} seconds at most`, `فيديو ${VIDEO_SECONDS} ثانية بالكتير`)); return }
    clear(); setFile(f)
  }
  const chip = (on: boolean) => `min-h-11 rounded-xl border px-3 text-sm font-medium disabled:opacity-60 ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`
  const refused = d.children.filter((c) => !c.agreed)
  if (!d.ready) return <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{L('Photos storage is not connected yet: tell the TechNova management.', 'مكان حفظ الصور لسه ماتوصّلش: بلّغ إدارة TechNova.')}</p>
  if (!d.children.length) return <p className="text-sm text-slate-500">{L('Take the attendance first: only children who came can be in a photo.', 'سجّل الحضور الأول: الصورة فيها اللي حضروا بس.')}</p>
  return (
    <div className="space-y-3" data-testid="photo-upload">
      {refused.length > 0 && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900"><b>{L('Do not photograph: ', 'ماتصوّرش: ')}</b>{refused.map((c) => c.name).join(L(', ', '، '))}</p>}
      {!d.left ? <p className="text-sm text-slate-500">{L(`${d.perSession} photos: the most for one session.`, `${d.perSession} صورة: ده أقصى عدد في الحصة.`)}</p>
        : !file && <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-sky-300 bg-sky-50 text-sm font-semibold text-sky-900 focus-within:ring-2"><Camera className="h-5 w-5" />{L('Add a photo or a short video', 'ضيف صورة أو فيديو قصير')}<input type="file" accept="image/*,video/*" className="sr-only" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} /></label>}
      {file && (
        <div className="space-y-3 rounded-2xl border border-slate-200 p-3">
          {look && video && <video src={look} controls playsInline className="mx-auto max-h-64 rounded-xl" />}
          {look && !video && <img src={look} alt={L('The photo you chose', 'الصورة اللي اخترتها')} className="mx-auto max-h-64 rounded-xl object-contain" />}
          <p className="text-sm font-semibold">{L('Who is in it?', 'مين فيها؟')}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={noFaces} onClick={() => { setNoFaces(!noFaces); setIds([]) }} className={chip(noFaces)}>{L('No faces', 'مفيش وشوش')}</button>
            {!noFaces && d.children.map((c) => <button key={c.id} type="button" disabled={!c.agreed} aria-pressed={ids.includes(c.id)} onClick={() => setIds((x) => (x.includes(c.id) ? x.filter((y) => y !== c.id) : [...x, c.id]))} className={chip(ids.includes(c.id))}>{c.agreed ? c.name : <s>{c.name}</s>}</button>)}
          </div>
          <Input className="h-11" dir="auto" maxLength={200} value={caption} onChange={(e) => setCaption(e.target.value)} aria-label={L('A line under it', 'سطر تحتها')} placeholder={L('A line under it, no names (optional)', 'سطر تحتها من غير أسماء (اختياري)')} />
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5 shrink-0" checked={all} onChange={(e) => setAll(e.target.checked)} />{L('I looked: no other child can be recognised in it', 'بصّيت كويس: مفيش طفل تاني باين فيها')}</label>
          <div className="flex gap-2"><Button className="h-11 flex-1" disabled={!all || (!noFaces && !ids.length) || send.isPending} onClick={() => send.mutate()}>{send.isPending ? L('Uploading…', 'بتترفع…') : L('Send', 'ابعت')}</Button><Button variant="outline" className="h-11" disabled={send.isPending} onClick={clear}>{L('Cancel', 'إلغاء')}</Button></div>
        </div>
      )}
    </div>
  )
}
