'use client'

/**
 * Registration د2 (owner 6/12): a student who signed up alone may ask a parent to pay and follow (optional). The student
 * writes the parent's name + mobile → a link to send on WhatsApp; the parent accepts on /family/parent/<token> and the
 * student moves into the parent's family account. API /api/guardian-portal/family/parent-link.
 */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Users, MessageCircle, Copy, X } from 'lucide-react'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { whatsappLink } from '@/lib/messages/render'

type Pending = { id: string; firstName: string; phoneEnd: string; expiresAt: string } | null

export function ParentLinkCard({ studentName }: { studentName: string }) {
  const qc = useQueryClient()
  const { data: pending } = useQuery({ queryKey: ['parent-link'], queryFn: async () => (await (await fetch('/api/guardian-portal/family/parent-link')).json())?.data as Pending })
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ firstName: '', phone: '' })
  const [link, setLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[document.documentElement.lang === 'ar' ? 1 : 0] : m)
  const msg = (url: string) => `${L('Hello! I made an account at TechNova to learn. Please open this link to follow and pay for my courses:', 'أهلاً! أنا عملت حساب في TechNova علشان أتعلم. افتح اللينك ده علشان تتابع وتدفع الكورسات بتاعتي:')} ${url}`

  const send = async () => {
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/guardian-portal/family/parent-link', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) return setErr(bi(j?.error?.message || L('Something went wrong', 'حصلت مشكلة')))
      setLink(`${window.location.origin}${j.data.path}`)
      setOpen(false)
      void qc.invalidateQueries({ queryKey: ['parent-link'] })
    } finally { setBusy(false) }
  }
  const cancel = async () => {
    await fetch('/api/guardian-portal/family/parent-link', { method: 'DELETE' })
    setLink(null); void qc.invalidateQueries({ queryKey: ['parent-link'] })
  }

  return (
    <section className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-sm">
      <p className="flex items-center gap-2 font-semibold text-slate-900"><Users className="h-4 w-4 text-indigo-600" aria-hidden />{L('Want your parents to pay and follow?', 'عايز أهلك يدفعوا ويتابعوا؟')}</p>
      <p className="text-slate-600">{L(`Optional. Once your parent accepts, ${studentName}'s account moves into the family account: they book and pay, you keep learning.`, `اختياري. لما ولي أمرك يوافق، حسابك يتنقل لحساب العيلة: هما يحجزوا ويدفعوا، وانت تكمّل تتعلم.`)}</p>
      {link ? (
        <div className="space-y-2">
          <p className="text-emerald-800">{L('Send this link to your parent:', 'ابعت اللينك ده لولي أمرك:')}</p>
          <div className="flex flex-wrap gap-2">
            <a href={whatsappLink(f.phone, msg(link)) ?? `https://wa.me/?text=${encodeURIComponent(msg(link))}`} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-emerald-600 px-3 font-semibold text-white"><MessageCircle className="h-4 w-4" />{L('Send on WhatsApp', 'ابعت على واتساب')}</a>
            <button type="button" onClick={() => { void navigator.clipboard?.writeText(link); notify.success(L('Copied', 'اتنسخ')) }} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-700"><Copy className="h-4 w-4" />{L('Copy the link', 'انسخ اللينك')}</button>
          </div>
        </div>
      ) : pending ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-slate-700">{L(`Waiting for ${pending.firstName} (…${pending.phoneEnd}) to accept.`, `مستنيين ${pending.firstName} (…${pending.phoneEnd}) يوافق.`)}</span>
          <button type="button" onClick={() => setOpen(true)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-700">{L('Send a new link', 'ابعت لينك جديد')}</button>
          <button type="button" onClick={() => void cancel()} className="inline-flex min-h-10 items-center gap-1 px-2 text-slate-500"><X className="h-4 w-4" />{L('Cancel', 'إلغاء')}</button>
        </div>
      ) : !open ? (
        <button type="button" onClick={() => setOpen(true)} className="min-h-10 rounded-lg border border-indigo-300 bg-white px-3 font-semibold text-indigo-700">{L('Ask my parent', 'ابعت لولي أمري')}</button>
      ) : null}
      {open && (
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <input aria-label={L("Parent's name", 'اسم ولي الأمر')} placeholder={L("Parent's name", 'اسم ولي الأمر')} className="h-10 rounded-lg border border-slate-300 bg-white px-3" value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} />
          <input aria-label={L("Parent's mobile", 'موبايل ولي الأمر')} placeholder={L("Parent's mobile", 'موبايل ولي الأمر')} dir="ltr" inputMode="tel" className="h-10 rounded-lg border border-slate-300 bg-white px-3" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          <button type="button" disabled={busy || f.firstName.trim().length < 2 || f.phone.replace(/\D/g, '').length < 10} onClick={() => void send()} className="min-h-10 rounded-lg bg-indigo-600 px-4 font-semibold text-white disabled:opacity-40">{busy ? L('Sending…', 'بيتبعت…') : L('Make the link', 'اعمل اللينك')}</button>
        </div>
      )}
      {err && <p role="alert" className="text-rose-700">{err}</p>}
    </section>
  )
}
