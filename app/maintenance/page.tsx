'use client'
/** Step 2 (owner 5/12): what everyone (except the Super Admin) sees while maintenance mode is on. Checks again every 30 s. */
import { useEffect, useState } from 'react'
import { Wrench } from 'lucide-react'
import { I18nProvider, L, useI18n } from '@/lib/i18n/client'
import { DEFAULT_AR, DEFAULT_EN } from '@/lib/maintenance/rules'

function View() {
  useI18n()
  const [s, setS] = useState<{ on: boolean; messageAr: string | null; messageEn: string | null; until: string | null } | null>(null)
  useEffect(() => {
    const load = () => fetch('/api/public/maintenance', { cache: 'no-store' }).then((r) => r.json()).then((d) => { setS(d); if (!d.on) window.location.href = '/dashboard' }).catch(() => {})
    load(); const t = setInterval(load, 30_000); return () => clearInterval(t)
  }, [])
  const back = s?.until ? new Date(s.until).toLocaleTimeString(L('en-GB', 'ar-EG-u-nu-latn'), { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' }) : null
  return (
    <main className="keep-light flex min-h-screen items-center justify-center bg-slate-50 p-6 text-center">
      <div className="max-w-sm space-y-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/bglogo.png" alt="TechNova" className="mx-auto h-10 w-auto" />
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-amber-700"><Wrench className="h-8 w-8" /></span>
        <h1 className="text-xl font-bold text-slate-900">{L('We are updating', 'بنحدّث السيستم')}</h1>
        <p className="text-sm text-slate-600">{L(s?.messageEn || DEFAULT_EN, s?.messageAr || DEFAULT_AR)}</p>
        {back && <p className="text-sm font-semibold text-indigo-700">{L(`Back at about ${back}`, `راجعين حوالي الساعة ${back}`)}</p>}
        <p className="text-xs text-slate-400">{L('This page opens the system by itself once we are back.', 'الصفحة دي هتفتح السيستم لوحدها أول ما نرجع.')}</p>
      </div>
    </main>
  )
}

export default function MaintenancePage() { return <I18nProvider><View /></I18nProvider> }
