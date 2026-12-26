'use client'

/** S2794: one paper made to measure — who signs it (one or two), the stamp, size, place and a line of text, with the result shown as it prints. */
import { useState } from 'react'
import Link from 'next/link'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { FootView, type FootPerson } from './PaperFoot'
import { isSigned, PAPER_SET, type PaperSet } from '@/lib/prints/rules'
import type { Board, PaperRow } from '@/app/dashboard/prints/page'

const field = 'h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm'
const SIZES = [['S', 'Small', 'صغير'], ['M', 'Medium', 'وسط'], ['L', 'Large', 'كبير']] as const
const PLACES = [['START', 'Signature first', 'التوقيع الأول'], ['CENTER', 'In the middle', 'في النص'], ['END', 'Stamp first', 'الختم الأول']] as const

function Pick<T extends string>({ label, items, value, onChange }: { label: string; items: readonly (readonly [T, string, string])[]; value: T; onChange: (v: T) => void }) {
  return (
    <fieldset className="space-y-1"><legend className="text-sm font-medium text-slate-700">{label}</legend>
      <div className="flex flex-wrap gap-2">{items.map(([k, en, ar]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)} className={`min-h-11 rounded-xl border px-3 text-sm ${value === k ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-800' : 'border-slate-200 bg-white text-slate-700'}`}>{L(en, ar)}</button>)}</div>
    </fieldset>
  )
}

export function PaperCustomise({ p, board, title, onClose, onSaved }: { p: PaperRow; board: Board; title: string; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<PaperSet>({ ...PAPER_SET, ...p.signedBy }), [busy, setBusy] = useState(false)
  const set = (x: Partial<PaperSet>) => setV((o) => ({ ...o, ...x }))
  const person = (id: string | null): FootPerson | null => { const s = board.signers.find((x) => x.id === id); return s ? { nameAr: s.nameAr ?? '', nameEn: s.nameEn ?? '', titleAr: s.titleAr ?? '', titleEn: s.titleEn ?? '', image: s.imageId ? `/api/certificate-assets/${s.imageId}` : null } : null }
  const save = async () => {
    setBusy(true)
    try { await fetchApi('/api/prints', { method: 'PATCH', body: JSON.stringify({ paper: p.key, set: v }) }); notify.success(L('Saved', 'اتحفظ')); onSaved(); onClose() } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  const who = (label: string, value: string | null, not: string | null, put: (id: string | null) => void) => (
    <label className="block space-y-1 text-sm font-medium text-slate-700">{label}
      <select className={field} value={value ?? ''} onChange={(e) => put(e.target.value || null)}><option value="">{L('Nobody', 'محدش')}</option>{board.signers.filter((s) => s.id !== not).map((s) => <option key={s.id} value={s.id}>{L(s.nameEn || s.nameAr, s.nameAr)}</option>)}</select>
    </label>
  )
  const setup = <Link href="/dashboard/prints?tab=sign" onClick={onClose} className="font-semibold text-indigo-700 underline">{L('Upload them here', 'ارفعهم من هنا')}</Link>
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="sm:max-w-lg" data-testid="paper-customise">
      <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
      <div className="space-y-3">
        {p.hand && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{L('This paper is signed with a pen, so nothing is signed for you. You can add a line at the bottom.', 'الورقة دي بتتمضي بالإيد، فالسيستم مش بيوقّع عليها. تقدر تضيف سطر تحتها.')}</p>}
        {p.sign && <>
          {(board.signers.length === 0 || !board.stampId) && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{board.signers.length === 0 ? L('No signature uploaded yet.', 'لسه مفيش توقيع مرفوع.') : L('No stamp uploaded yet.', 'لسه مفيش ختم مرفوع.')} {setup}</p>}
          {board.signers.length > 0 && <div className="grid gap-3 sm:grid-cols-2">
            {who(L('Signature', 'التوقيع'), v.signer, v.signer2, (signer) => set(signer ? { signer } : { signer: v.signer2, signer2: null }))}
            {v.signer && board.signers.length > 1 && who(L('A second signature', 'توقيع تاني'), v.signer2, v.signer, (signer2) => set({ signer2 }))}
          </div>}
          {board.stampId && <label className="flex min-h-11 items-center gap-2 text-sm text-slate-800"><input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={v.stamp} onChange={(e) => set({ stamp: e.target.checked })} />{L('With the TechNova stamp', 'بختم TechNova')}</label>}
          {isSigned(v) && <div className="grid gap-3 sm:grid-cols-2"><Pick label={L('Size', 'المقاس')} items={SIZES} value={v.size} onChange={(size) => set({ size })} /><Pick label={L('Place', 'المكان')} items={PLACES} value={v.place} onChange={(place) => set({ place })} /></div>}
        </>}
        <label className="block space-y-1 text-sm font-medium text-slate-700">{L('A line at the bottom (Arabic)', 'سطر تحت الورقة')}<input className={field} maxLength={200} value={v.noteAr} onChange={(e) => set({ noteAr: e.target.value })} placeholder={L('For example: thank you for your trust', 'مثلًا: شكرًا لثقتكم في TechNova')} /></label>
        <label className="block space-y-1 text-sm font-medium text-slate-700">{L('The same line in English', 'نفس السطر بالإنجليزي')}<input className={field} dir="ltr" maxLength={200} value={v.noteEn} onChange={(e) => set({ noteEn: e.target.value })} /></label>
        <div className="keep-light min-h-20 rounded-xl border border-dashed border-slate-300 bg-white px-4 pb-3" aria-label={L('How it prints', 'هتطلع كده')}>
          <p className="pt-2 text-xs text-slate-500">{L('How it prints', 'هتطلع كده')}</p>
          {isSigned(v) || v.noteAr || v.noteEn ? <FootView foot={{ ...v, signer: person(v.signer), signer2: person(v.signer2), stamp: v.stamp && board.stampId ? `/api/certificate-assets/${board.stampId}` : null }} /> : <p className="py-3 text-center text-sm text-slate-500">{L('Nothing at the bottom of this paper', 'مفيش حاجة تحت الورقة دي')}</p>}
        </div>
        <Button className="h-11 w-full" disabled={busy} onClick={save}>{L('Save', 'حفظ')}</Button>
      </div>
    </DialogContent></Dialog>
  )
}
