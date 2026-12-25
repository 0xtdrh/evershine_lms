'use client'

/** S2765: the signatures and the stamp are uploaded once; every paper then says who signs it. */
import { useState } from 'react'
import { Plus, Trash2, Upload } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { PAPERS, type PrintsSettings, type Signer } from '@/lib/prints/rules'
import type { Board } from '@/app/dashboard/prints/page'

export async function uploadSignature(file: File): Promise<string> {
  const r = await fetch('/api/certificate-assets', { method: 'POST', headers: { 'x-kind': 'SIGNATURE', 'Content-Type': file.type || 'application/octet-stream' }, body: file })
  const j = await r.json().catch(() => null)
  if (!r.ok || !j?.success) throw new Error(j?.error?.message ?? L('Upload failed', 'الرفع فشل'))
  return j.data.id as string
}
const field = 'h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm'

export function Signatures({ board, onSaved }: { board: Board; onSaved: () => void }) {
  const ar = useI18n().locale === 'ar'
  const [v, setV] = useState<PrintsSettings>({ signers: board.signers, stampId: board.stampId, papers: Object.fromEntries(board.papers.filter((p) => p.signedBy).map((p) => [p.key, p.signedBy!])) })
  const [busy, setBusy] = useState(false)
  const signer = (i: number, p: Partial<Signer>) => setV((o) => ({ ...o, signers: o.signers.map((s, k) => (k === i ? { ...s, ...p } : s)) }))
  const paper = (key: string, p: Partial<{ signer: string | null; stamp: boolean }>) => setV((o) => ({ ...o, papers: { ...o.papers, [key]: { signer: null, stamp: false, ...o.papers[key], ...p } } }))
  const take = async (f: File | undefined, put: (id: string) => void) => { if (!f) return; setBusy(true); try { put(await uploadSignature(f)) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) } }
  const save = async () => { setBusy(true); try { await fetchApi('/api/prints', { method: 'PUT', body: JSON.stringify(v) }); notify.success(L('Saved', 'اتحفظ')); onSaved() } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) } }
  const pic = (id: string | null, put: (id: string) => void, label: string) => (
    <div className="flex items-center gap-3">
      {id ? <img src={`/api/certificate-assets/${id}`} alt={label} className="keep-light h-14 w-28 rounded-lg border border-slate-200 bg-white object-contain p-1" /> : <span className="flex h-14 w-28 items-center justify-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-500">{L('No picture', 'مفيش صورة')}</span>}
      <label className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-semibold text-indigo-700"><Upload className="h-4 w-4" />{id ? L('Change', 'غيّر') : label}<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => take(e.target.files?.[0], put)} /></label>
    </div>
  )
  return (
    <div className="space-y-4" data-testid="signatures">
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-bold text-slate-900">{L('Who signs for TechNova', 'مين بيوقّع عن TechNova')}</h2>
        <p className="text-sm text-slate-600">{L('A picture of the signature on white or clear background. It is kept in our system and shown only on the papers you choose.', 'صورة التوقيع على خلفية بيضا أو شفافة. بتتحفظ عندنا وبتظهر على الأوراق اللي تختارها بس.')}</p>
        <div className="grid gap-3 lg:grid-cols-2">{v.signers.map((s, i) => (
          <div key={s.id} className="space-y-2 rounded-xl bg-slate-50 p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <input className={field} value={s.nameAr} maxLength={80} onChange={(e) => signer(i, { nameAr: e.target.value })} placeholder={L('Name (Arabic)', 'الاسم')} aria-label={L('Name (Arabic)', 'الاسم')} />
              <input className={field} value={s.nameEn} maxLength={80} dir="ltr" onChange={(e) => signer(i, { nameEn: e.target.value })} placeholder={L('Name (English)', 'الاسم بالإنجليزي')} aria-label={L('Name (English)', 'الاسم بالإنجليزي')} />
              <input className={field} value={s.titleAr} maxLength={80} onChange={(e) => signer(i, { titleAr: e.target.value })} placeholder={L('Title (Arabic)', 'الصفة: المدير التنفيذي')} aria-label={L('Title (Arabic)', 'الصفة')} />
              <input className={field} value={s.titleEn} maxLength={80} dir="ltr" onChange={(e) => signer(i, { titleEn: e.target.value })} placeholder={L('Title (English)', 'الصفة بالإنجليزي')} aria-label={L('Title (English)', 'الصفة بالإنجليزي')} />
            </div>
            <div className="flex items-center justify-between">{pic(s.imageId, (id) => signer(i, { imageId: id }), L('Upload the signature', 'ارفع التوقيع'))}<button type="button" className="min-h-11 px-3 text-red-700" aria-label={L('Remove', 'شيل')} onClick={() => setV((o) => ({ ...o, signers: o.signers.filter((_, k) => k !== i) }))}><Trash2 className="h-4 w-4" /></button></div>
          </div>
        ))}</div>
        {v.signers.length < 10 && <Button variant="outline" className="h-11" onClick={() => setV((o) => ({ ...o, signers: [...o.signers, { id: `s${Date.now().toString(36)}`, nameAr: '', nameEn: '', titleAr: '', titleEn: '', imageId: null }] }))}><Plus className="me-1 h-4 w-4" />{L('Add a person', 'ضيف شخص')}</Button>}
        <div className="border-t border-slate-100 pt-3"><h3 className="mb-2 text-sm font-semibold text-slate-800">{L('The stamp', 'الختم')}</h3>{pic(v.stampId, (id) => setV((o) => ({ ...o, stampId: id })), L('Upload the stamp', 'ارفع الختم'))}</div>
      </section>
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="mb-1 font-bold text-slate-900">{L('Who signs what', 'مين بيوقّع على إيه')}</h2>
        <p className="mb-2 text-sm text-slate-600">{L('A draft or a cancelled paper is never signed.', 'المسودة أو الورقة الملغية عمرها ما بتتوقّع.')}</p>
        <ul className="divide-y divide-slate-100">{PAPERS.filter((p) => p.sign).map((p) => (
          <li key={p.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="text-sm font-medium text-slate-800">{ar ? p.ar : p.en}</span>
            <span className="flex items-center gap-3">
              <select className="h-11 rounded-xl border border-slate-300 bg-white px-2 text-sm" aria-label={ar ? p.ar : p.en} value={v.papers[p.key]?.signer ?? ''} onChange={(e) => paper(p.key, { signer: e.target.value || null })}><option value="">{L('No signature', 'من غير توقيع')}</option>{v.signers.filter((s) => s.nameAr.trim()).map((s) => <option key={s.id} value={s.id}>{ar ? s.nameAr : s.nameEn || s.nameAr}</option>)}</select>
              <label className="flex min-h-11 items-center gap-1 text-sm text-slate-700"><input type="checkbox" className="h-5 w-5 accent-indigo-600" disabled={!v.stampId} checked={!!v.papers[p.key]?.stamp} onChange={(e) => paper(p.key, { stamp: e.target.checked })} />{L('Stamp', 'ختم')}</label>
            </span>
          </li>
        ))}</ul>
      </section>
      <Button className="h-11" disabled={busy || v.signers.some((s) => s.nameAr.trim().length < 2)} onClick={save}>{L('Save', 'حفظ')}</Button>
    </div>
  )
}
