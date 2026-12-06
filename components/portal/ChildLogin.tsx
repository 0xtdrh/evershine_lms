'use client'

/**
 * Registration د2 (owner 5/12): the parent sees how a child signs in (username «ahmed.tn24» + the password the parent
 * chooses here). The system never shows a password.
 */
import { useState } from 'react'
import { KeyRound, Copy } from 'lucide-react'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

export function ChildLogin({ person, firstName, username }: { person: string; firstName: string; username: string }) {
  const [open, setOpen] = useState(false)
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[document.documentElement.lang === 'ar' ? 1 : 0] : m)
  const save = async () => {
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/guardian-portal/family/child-password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ person, password: pw }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) return setErr(bi(j?.error?.message || L('Something went wrong', 'حصلت مشكلة')))
      setOpen(false); setPw('')
      notify.success(L(`Saved. ${firstName} signs in with ${username} and the new password.`, `اتحفظ. ${firstName} يدخل بـ ${username} والباسورد الجديد.`))
    } finally { setBusy(false) }
  }
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <KeyRound className="h-4 w-4 text-indigo-600" aria-hidden />
        <span>{L(`${firstName}'s username:`, `اسم دخول ${firstName}:`)}</span>
        <b dir="ltr" className="rounded bg-white px-2 py-0.5 font-mono">{username}</b>
        <button type="button" aria-label={L('Copy', 'انسخ')} className="text-slate-500 hover:text-indigo-700" onClick={() => { void navigator.clipboard?.writeText(username); notify.success(L('Copied', 'اتنسخ')) }}><Copy className="h-4 w-4" /></button>
      </p>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 font-semibold text-slate-700">{L(`Choose a password for ${firstName}`, `اختار باسورد لـ ${firstName}`)}</button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <input type="password" autoComplete="new-password" aria-label={L('New password', 'الباسورد الجديد')} placeholder={L('New password (8+)', 'باسورد جديد (8 أو أكتر)')} className="h-10 flex-1 rounded-lg border border-slate-300 bg-white px-3" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button type="button" disabled={busy || pw.length < 8} onClick={() => void save()} className="min-h-10 rounded-lg bg-indigo-600 px-4 font-semibold text-white disabled:opacity-40">{busy ? L('Saving…', 'بيتحفظ…') : L('Save', 'احفظ')}</button>
          <button type="button" onClick={() => { setOpen(false); setPw(''); setErr(null) }} className="min-h-10 px-2 text-slate-500">{L('Cancel', 'إلغاء')}</button>
        </div>
      )}
      {err && <p role="alert" className="text-rose-700">{err}</p>}
    </div>
  )
}
