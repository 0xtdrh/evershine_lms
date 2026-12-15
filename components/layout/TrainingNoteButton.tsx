'use client'

/**
 * S1012 (owner 15/12): «عندي ملاحظة» — a small button in the TRAINING copy only (rendered by TrainingBanner when TRAINING_MODE=1).
 * The person writes what bothered them; the page and the screen size are added by themselves. The Super Admin / Admin see
 * «الملاحظات» (the list + download) at /dashboard/training-notes.
 */
import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

export function TrainingNoteButton() {
  useI18n()
  const { data: session } = useSession()
  const path = usePathname() || '/'
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  if (!session?.user || !path.startsWith('/dashboard')) return null
  const isTeam = ['SUPER_ADMIN', 'ADMIN'].includes(String(session.user.role))

  const send = async () => {
    setBusy(true)
    try {
      await fetchApi('/api/training-notes', { method: 'POST', body: JSON.stringify({ text, page: path, screen: `${window.innerWidth}x${window.innerHeight}` }) })
      notify.success(L('Thank you — your note was sent', 'شكراً — ملاحظتك اتبعتت'))
      setText(''); setOpen(false)
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="keep-light fixed bottom-24 start-3 z-[250] print:hidden sm:bottom-4" data-testid="training-note">
      {open ? (
        <div className="w-[min(22rem,calc(100vw-1.5rem))] space-y-2 rounded-2xl border border-amber-300 bg-white p-3 shadow-2xl">
          <p className="text-sm font-bold text-slate-900">💬 {L('I have a note', 'عندي ملاحظة')}</p>
          <p className="text-xs text-slate-500">{L('What was hard, unclear or slow on this page? The page is added by itself.', 'إيه اللي كان صعب أو مش واضح أو بطيء في الصفحة دي؟ الصفحة بتتسجل لوحدها.')}</p>
          <textarea autoFocus rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} aria-label={L('Note', 'الملاحظة')} className="w-full rounded-xl border border-slate-200 p-2 text-sm" />
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(false)} className="min-h-10 rounded-xl border border-slate-200 px-3 text-sm text-slate-600">{L('Close', 'اقفل')}</button>
            <button type="button" disabled={busy || text.trim().length < 3} onClick={send} className="min-h-10 flex-1 rounded-xl bg-amber-500 text-sm font-bold text-amber-950 disabled:opacity-40">{busy ? L('Sending…', 'بيتبعت…') : L('Send', 'ابعت')}</button>
          </div>
          {isTeam && <Link href="/dashboard/training-notes" className="block text-center text-xs font-semibold text-indigo-700 underline">{L('All notes', 'كل الملاحظات')}</Link>}
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="min-h-10 rounded-full bg-amber-400 px-3 text-xs font-bold text-amber-950 shadow-lg">💬 {L('I have a note', 'عندي ملاحظة')}</button>
      )}
    </div>
  )
}
