'use client'

/** S2402: the photos of one session inside the attendance screens — pick a photo, choose who is in it, send it to be checked. */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { MAX_MB } from '@/lib/albums/rules'
import { Camera } from 'lucide-react'
import { PhotoCard, type TeamPhoto } from './PhotoCard'

interface Data { on: boolean; ready: boolean; perSession: number; left: number; canUpload: boolean; canCheck: boolean; children: { id: string; name: string; agreed: boolean }[]; photos: TeamPhoto[] }
interface Sign { timestamp: number; signature: string; cloudName: string; apiKey: string; folder: string; allowedFormats: string; type: string }

export function SessionAlbumPanel({ groupId, date }: { groupId: string; date: string }) {
  const qc = useQueryClient(), base = `/api/albums/group/${groupId}`
  const { data: d } = useQuery({ queryKey: ['album', groupId, date], queryFn: () => fetchApi<Data>(`${base}?date=${date}`), enabled: !!groupId && !!date, retry: false })
  const [file, setFile] = useState<File | null>(null)
  const [look, setLook] = useState('')
  const [ids, setIds] = useState<string[]>([])
  const [noFaces, setNoFaces] = useState(false)
  const [all, setAll] = useState(false)
  const [caption, setCaption] = useState('')
  const clear = () => { setFile(null); setIds([]); setNoFaces(false); setAll(false); setCaption('') }
  useEffect(() => { if (!file) { setLook(''); return } const u = URL.createObjectURL(file); setLook(u); return () => URL.revokeObjectURL(u) }, [file])
  useEffect(clear, [groupId, date])
  const send = useMutation({
    mutationFn: async () => {
      const s = await fetchApi<Sign>(base, { method: 'POST', body: JSON.stringify({ action: 'sign', date }) })
      const fd = new FormData()
      fd.append('file', file!); fd.append('api_key', s.apiKey); fd.append('timestamp', String(s.timestamp)); fd.append('signature', s.signature); fd.append('folder', s.folder); fd.append('allowed_formats', s.allowedFormats); fd.append('type', s.type)
      const res = await fetch(`https://api.cloudinary.com/v1_1/${s.cloudName}/image/upload`, { method: 'POST', body: fd })
      const j = await res.json().catch(() => null)
      if (!res.ok || !j?.public_id) throw new Error(L('The photo was not uploaded. Try again.', 'الصورة ماترفعتش. جرّب تاني.'))
      return fetchApi<{ status: string }>(base, { method: 'POST', body: JSON.stringify({ date, media: { publicId: j.public_id, resourceType: 'image', format: j.format, bytes: j.bytes }, caption: caption || null, studentIds: ids, noFaces, allTagged: true }) })
    },
    onSuccess: (r) => { notify.success(r.status === 'APPROVED' ? L('It is in the album', 'نزلت في الألبوم') : L('Sent to the manager to check', 'راحت للمدير يراجعها')); clear(); void qc.invalidateQueries({ queryKey: ['album'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!d || !d.on || (!d.canUpload && !d.photos.length)) return null
  const pick = (f: File | undefined) => { if (!f) return; if (!f.type.startsWith('image/') || f.size > MAX_MB * 1024 * 1024) { notify.error(L(`A photo of ${MAX_MB} MB at most`, `صورة ${MAX_MB} ميجا بالكتير`)); return } clear(); setFile(f) }
  const chip = (on: boolean) => `min-h-11 rounded-xl border px-3 text-sm font-medium disabled:opacity-60 ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`
  const refused = d.children.filter((c) => !c.agreed)
  return (
    <Card data-testid="session-album">
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Camera className="h-5 w-5 text-sky-700" />{L('Photos of the session', 'صور الحصة')}</CardTitle><CardDescription>{L('Each family sees only the photos of its own child, and only if it agreed.', 'كل أهل بيشوفوا صور طفلهم بس، ولو كانوا موافقين.')}</CardDescription></CardHeader>
      <CardContent className="space-y-3">
        {d.canUpload && (!d.ready ? <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{L('Photos storage is not connected yet: tell the management.', 'مكان حفظ الصور لسه ماتوصّلش: بلّغ الإدارة.')}</p>
          : !d.children.length ? <p className="text-sm text-slate-500">{L('Take the attendance first: only children who came can be in a photo.', 'سجّل الحضور الأول: الصورة فيها اللي حضروا بس.')}</p>
            : !d.left ? <p className="text-sm text-slate-500">{L(`${d.perSession} photos: the most for one session.`, `${d.perSession} صورة: ده أقصى عدد في الحصة.`)}</p>
              : !file && <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-sky-300 bg-sky-50 text-sm font-semibold text-sky-900 focus-within:ring-2"><Camera className="h-5 w-5" />{L('Add a photo', 'ضيف صورة')}<input type="file" accept="image/*" className="sr-only" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} /></label>)}
        {d.canUpload && refused.length > 0 && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900"><b>{L('Do not photograph: ', 'ماتصوّرش: ')}</b>{refused.map((c) => c.name).join(L(', ', '، '))}</p>}
        {file && (
          <div className="space-y-3 rounded-2xl border border-slate-200 p-3">
            {look && <img src={look} alt={L('The photo you chose', 'الصورة اللي اخترتها')} className="mx-auto max-h-64 rounded-xl object-contain" />}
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
        {d.photos.length > 0 && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{d.photos.map((p) => <PhotoCard key={p.id} p={p} manager={d.canCheck} mayHide={d.canUpload} />)}</div>}
      </CardContent>
    </Card>
  )
}
