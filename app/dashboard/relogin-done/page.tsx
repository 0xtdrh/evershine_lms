'use client'

/** Q03 (owner 15/12): opened in a new tab after signing in again from the «your sign-in ended» window. */
import { useEffect } from 'react'
import { L, useI18n } from '@/lib/i18n/client'

export default function ReloginDone() {
  useI18n()
  useEffect(() => { const t = setTimeout(() => { try { window.close() } catch { /* a tab the script did not open stays */ } }, 2500); return () => clearTimeout(t) }, [])
  return (
    <div className="mx-auto mt-16 max-w-md space-y-2 rounded-3xl border border-emerald-200 bg-emerald-50 p-6 text-center">
      <p className="text-3xl">✅</p>
      <p className="text-lg font-bold text-emerald-900">{L('You are signed in again', 'دخلت تاني')}</p>
      <p className="text-sm text-emerald-800">{L('Go back to the tab you were working in and press «I signed in — continue», then save.', 'ارجع للتاب اللي كنت شغال فيه ودوس «دخلت — كمّل»، وبعدين احفظ.')}</p>
    </div>
  )
}
