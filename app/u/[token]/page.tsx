'use client'

/** 6-2 (S123): «stop news and offers» — opened from the link at the end of a marketing message. No login. */
import { use, useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'

function View({ token }: { token: string }) {
  useI18n()
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['unsub', token], queryFn: () => fetchApi<{ contact: string; status: string }>(`/api/public/unsubscribe/${token}`), retry: false })
  const [busy, setBusy] = useState(false)
  const set = async (status: 'NO' | 'YES') => { setBusy(true); try { await fetchApi(`/api/public/unsubscribe/${token}`, { method: 'POST', body: JSON.stringify({ status }) }); await refetch() } finally { setBusy(false) } }
  return (
    <div className="keep-light min-h-screen bg-slate-50 px-4 py-6">
      <div className="mx-auto max-w-md space-y-4">
        <div className="flex items-center justify-between"><Link href="/">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/brand/bglogo.png" alt="TechNova" className="h-9" /></Link><LanguageSwitch /></div>
        <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 text-center">
          {isLoading ? <p className="text-slate-500">…</p> : error || !data ? <p className="text-slate-600">{L('This link is not valid.', 'اللينك ده مش شغال.')}</p> : (
            <>
              <p className="text-lg font-bold text-slate-900">{L('News and offers from TechNova', 'أخبار وعروض TechNova')}</p>
              <p className="text-sm text-slate-500" dir="ltr">{data.contact}</p>
              {data.status === 'NO' ? (
                <>
                  <p className="rounded-2xl bg-emerald-50 p-3 text-emerald-800">{L('Done — you will not get news and offers. Messages about your child (sessions, invoices) still arrive.', 'تمام — مش هتوصلك أخبار وعروض. الرسايل الخاصة بابنك (الحصص والفواتير) هتفضل توصل.')}</p>
                  <button type="button" disabled={busy} onClick={() => set('YES')} className="text-sm font-semibold text-indigo-600 underline">{L('I changed my mind — send them again', 'غيّرت رأيي — ابعتوها تاني')}</button>
                </>
              ) : (
                <button type="button" disabled={busy} onClick={() => set('NO')} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-slate-900 font-semibold text-white">{L('Stop news and offers', 'وقّف الأخبار والعروض')}</button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default function UnsubscribePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  return <I18nProvider><View token={token} /></I18nProvider>
}
