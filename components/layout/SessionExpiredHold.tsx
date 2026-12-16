'use client'

/**
 * Q03 / S899 (owner 15/12): the sign-in ended while something typed was not saved yet. Instead of leaving for the sign-in
 * page (and losing it), this window stays over the page: sign in again in a NEW tab, come back, press «Continue», then save
 * again. «Leave» = the old way (sign out → sign-in page). Mounted once in the dashboard layout.
 */
import { useEffect, useState } from 'react'
import { L, useI18n } from '@/lib/i18n/client'
import { sessionHoldResolved, signOutToLogin } from '@/lib/api-client'
import { forgetTyping, SESSION_HOLD_EVENT } from '@/lib/ui/typed-guard'

export function SessionExpiredHold() {
  useI18n()
  const [open, setOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  const [notYet, setNotYet] = useState(false)
  useEffect(() => {
    const on = () => { setOpen(true); setNotYet(false) }
    window.addEventListener(SESSION_HOLD_EVENT, on)
    return () => window.removeEventListener(SESSION_HOLD_EVENT, on)
  }, [])
  if (!open) return null

  const continueWork = async () => {
    setChecking(true)
    try {
      const r = await fetch('/api/auth/session', { credentials: 'include', cache: 'no-store' })
      const s = r.ok ? await r.json().catch(() => null) : null
      if (s?.user) { sessionHoldResolved(); setOpen(false) } else setNotYet(true)
    } catch { setNotYet(true) } finally { setChecking(false) }
  }

  return (
    <div role="alertdialog" aria-modal="true" aria-labelledby="tn-hold-title" className="fixed inset-0 z-[200] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4" data-testid="session-hold">
      <div className="w-full max-w-md space-y-3 rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl sm:rounded-3xl">
        <p id="tn-hold-title" className="text-lg font-bold text-slate-900">🔒 {L('Your sign-in ended', 'الدخول خلص')}</p>
        <p className="text-sm text-slate-600">{L('What you typed is still here. Sign in again in a new tab, come back to this tab and press «Continue», then save again.', 'اللي كتبته لسه موجود. ادخل تاني في تاب جديد، وارجع للتاب ده ودوس «كمّل»، وبعدين احفظ تاني.')}</p>
        {notYet && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">{L('Not signed in yet — sign in in the new tab first.', 'لسه ما دخلتش — ادخل في التاب الجديد الأول.')}</p>}
        <a href="/login?callbackUrl=%2Fdashboard%2Frelogin-done" target="_blank" rel="noopener" className="flex min-h-11 w-full items-center justify-center rounded-xl bg-indigo-600 text-sm font-bold text-white">{L('Sign in in a new tab', 'ادخل في تاب جديد')}</a>
        <div className="flex gap-2">
          <button type="button" onClick={() => { forgetTyping(); setOpen(false); signOutToLogin() }} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm text-slate-600">{L('Leave without saving', 'اطلع من غير حفظ')}</button>
          <button type="button" disabled={checking} onClick={continueWork} className="min-h-11 flex-1 rounded-xl border border-indigo-200 bg-indigo-50 text-sm font-bold text-indigo-700 disabled:opacity-50">{checking ? L('Checking…', 'بيتأكد…') : L('I signed in — continue', 'دخلت — كمّل')}</button>
        </div>
      </div>
    </div>
  )
}
