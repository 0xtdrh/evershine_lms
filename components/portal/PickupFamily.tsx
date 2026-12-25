'use client'

/**
 * S638 «who collects him» (owner 9/12) in the child's file: the parents always may; the family adds up to 4 more people
 * (name, relation, mobile, photo — the desk compares the face). Above the pickup age the family may allow «leaves alone».
 */

import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Loader2, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { FacePhoto } from '@/components/ui/face-photo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StillNeeded } from '@/components/ui/still-needed'

interface Data { on: boolean; maxAge: number; maxPeople: number; canWalkAlone: boolean; walksAlone: boolean; people: { id: string; name: string; relation: string; phone: string; photo: string | null }[] }

/** A phone photo → ≤ 400 px JPEG data URL (well under the 200 KB limit). */
async function smallPhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file)
  const k = Math.min(1, 400 / Math.max(img.width, img.height))
  const cv = document.createElement('canvas')
  cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k)
  cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
  return cv.toDataURL('image/jpeg', 0.8)
}

export function PickupFamily({ studentId, firstName, girl = false }: { studentId: string; firstName: string; girl?: boolean }) {
  const qc = useQueryClient()
  const key = ['pickup-family', studentId]
  const url = `/api/guardian-portal/pickup?studentId=${studentId}`
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => fetchApi<Data>(url), retry: false })
  const [f, setF] = useState({ name: '', relation: '', phone: '', photo: '' })
  const [adding, setAdding] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const done = () => qc.invalidateQueries({ queryKey: key })
  const add = useMutation({
    mutationFn: () => fetchApi(url, { method: 'POST', body: JSON.stringify({ ...f, photo: f.photo || null }) }),
    onSuccess: () => { notify.success(L('Added', 'اتضاف')); setF({ name: '', relation: '', phone: '', photo: '' }); setAdding(false); done() },
    onError: (e: Error) => notify.error(e.message),
  })
  const remove = useMutation({ mutationFn: (id: string) => fetchApi(`${url}&personId=${id}`, { method: 'DELETE' }), onSuccess: done, onError: (e: Error) => notify.error(e.message) })
  const alone = useMutation({ mutationFn: (v: boolean) => fetchApi(url, { method: 'PUT', body: JSON.stringify({ walksAlone: v }) }), onSuccess: done, onError: (e: Error) => notify.error(e.message) })
  if (isLoading) return <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
  if (!data) return null
  if (!data.on) return <p className="text-sm text-slate-600">{L('The branch does not use pickup now.', 'الفرع مش شغّال بالاستلام دلوقتي.')}</p>
  return (
    <div className="space-y-3 text-sm" data-testid="pickup-family">
      <p className="text-slate-600">{L(`After a branch session, ${firstName} is handed only to the parents or the people below. The desk checks the photo.`, `بعد حصة الفرع، ${firstName} ${girl ? 'بتتسلّم' : 'بيتسلّم'} بس للأهل أو للناس اللي تحت. الاستقبال بيقارن بالصورة.`)}</p>
      {data.people.map((p) => (
        <div key={p.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2">
          <FacePhoto src={p.photo} />
          <div className="min-w-0 flex-1"><div className="truncate font-semibold">{p.name}</div><div className="text-xs text-slate-500">{p.relation} · <span dir="ltr">{p.phone}</span></div></div>
          <button type="button" aria-label={L('Remove', 'شيله')} className="inline-flex h-10 w-10 items-center justify-center text-rose-600" onClick={async () => { if (await ask(L(`Remove ${p.name}?`, `تشيل ${p.name}؟`), { danger: true })) remove.mutate(p.id) }}><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
      {data.people.length < data.maxPeople && !adding && <Button variant="outline" onClick={() => setAdding(true)} data-testid="pickup-add">{L(girl ? '+ Someone else may collect her' : '+ Someone else may collect him', girl ? '+ حد تاني يقدر يستلمها' : '+ حد تاني يقدر يستلمه')}</Button>}
      {adding && (
        <div className="space-y-2 rounded-xl border border-sky-200 bg-sky-50/50 p-3">
          <Input placeholder={L('Name', 'الاسم')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <Input placeholder={L('Relation (uncle, driver…)', 'صلة القرابة (خال، سواق…)')} value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })} />
          <Input placeholder="01xxxxxxxxx" inputMode="tel" dir="ltr" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={async (e) => { const file = e.target.files?.[0]; if (file) { try { setF({ ...f, photo: await smallPhoto(file) }) } catch { notify.error(L('Could not read the photo', 'مقدرناش نقرا الصورة')) } } }} />
          <div className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {f.photo && <img src={f.photo} alt="" className="h-12 w-12 rounded-xl object-cover" />}
            <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}><Camera className="me-1 h-4 w-4" />{f.photo ? L('Change photo', 'غيّر الصورة') : L('Photo (better with one)', 'صورة (يفضّل، علشان الاستقبال يعرفه)')}</Button>
          </div>
          <StillNeeded items={[f.name.trim().length < 2 && L('the name', 'الاسم'), f.relation.trim().length < 2 && L('the relation', 'صلة القرابة'), f.phone.trim().length < 10 && L('the mobile', 'رقم الموبايل')]} />
          <div className="flex gap-2">
            <Button size="sm" disabled={add.isPending || f.name.trim().length < 2 || f.relation.trim().length < 2 || f.phone.trim().length < 10} onClick={() => add.mutate()}>{add.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Add', 'ضيف')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        </div>
      )}
      {data.canWalkAlone
        ? <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3"><input type="checkbox" checked={data.walksAlone} disabled={alone.isPending} onChange={(e) => alone.mutate(e.target.checked)} data-testid="pickup-alone" />{L(`${firstName} may leave alone after the session`, `${firstName} ${girl ? 'تقدر تمشي لوحدها' : 'يقدر يمشي لوحده'} بعد الحصة`)}</label>
        : <p className="text-xs text-slate-500">{L(`Up to ${data.maxAge} years someone must collect ${girl ? 'her' : 'him'}.`, `لحد ${data.maxAge} سنين لازم حد ${girl ? 'يستلمها' : 'يستلمه'}.`)}</p>}
    </div>
  )
}
