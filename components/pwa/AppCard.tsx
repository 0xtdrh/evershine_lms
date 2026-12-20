'use client'
/**
 * Step 2 (owner 5/12): «TechNova on your phone» — install the app from the site (Android: one tap; iPhone: the steps
 * page) + switch phone notifications on / off for this phone. Shown on the home page until both are done; always in
 * Settings → Appearance. No store needed: updates reach everyone at once.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { BellRing, Download, Smartphone } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { canOfferInstall, isInstalled, isIPhone, keyBytes, offerInstall, onInstallChange, pushSupported } from './install'

export function AppCard({ compact = false }: { compact?: boolean }) {
  useI18n()
  const [, tick] = useState(0)
  const [installed, setInstalled] = useState(false)
  const [pushOn, setPushOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    setInstalled(isInstalled())
    setHidden(compact && localStorage.getItem('tn_app_card_hidden') === '1')
    const off = onInstallChange(() => tick((n) => n + 1))
    if (pushSupported()) navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()).then((s) => setPushOn(!!s)).catch(() => setPushOn(false))
    else setPushOn(false)
    return off
  }, [compact])

  const turnOn = async () => {
    setBusy(true)
    try {
      if (!pushSupported()) { notify.error(L('This browser cannot show notifications. On iPhone: add the app to the home screen first.', 'المتصفح ده مش بيدعم الإشعارات. على الآيفون: ضيف التطبيق للشاشة الرئيسية الأول.')); return }
      const perm = await Notification.requestPermission()
      if (perm !== 'granted') { notify.error(L('Notifications are blocked for this site in the phone settings.', 'الإشعارات مقفولة للموقع ده من إعدادات الموبايل.')); return }
      const reg = await navigator.serviceWorker.ready
      const { publicKey } = await fetchApi<{ publicKey: string }>('/api/push/subscribe')
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
      await fetchApi('/api/push/subscribe', { method: 'POST', body: JSON.stringify({ subscription: sub.toJSON() }) })
      setPushOn(true)
      notify.success(L('Notifications are on for this phone', 'الإشعارات اشتغلت على الموبايل ده'))
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  const turnOff = async () => {
    setBusy(true)
    try {
      const reg = await navigator.serviceWorker.getRegistration()
      const sub = await reg?.pushManager.getSubscription()
      if (sub) { await fetchApi('/api/push/subscribe', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe() }
      setPushOn(false)
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  const install = async () => {
    if (canOfferInstall()) { if (await offerInstall()) setInstalled(true); return }
    window.location.href = '/app'
  }

  if (hidden || (compact && installed && pushOn)) return null
  return (
    <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 text-sm" data-testid="app-card">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white"><Smartphone className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-slate-900">{L('TechNova on your phone', 'TechNova على موبايلك')}</p>
          <p className="text-xs text-slate-600">{L('Open it like an app and get notified at once (absence, invoices, session reports).', 'افتحه زي أي تطبيق، ويوصلك إشعار على طول (غياب، فواتير، تقارير الحصص).')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {!installed && <Button size="sm" onClick={install}><Download className="me-1 h-4 w-4" />{isIPhone() ? L('How to add it on iPhone', 'إزاي تضيفه على الآيفون') : L('Download the app', 'نزّل التطبيق')}</Button>}
            {pushOn === false && <Button size="sm" variant="outline" disabled={busy} onClick={turnOn}><BellRing className="me-1 h-4 w-4" />{L('Turn on notifications', 'شغّل الإشعارات')}</Button>}
            {pushOn && !compact && <Button size="sm" variant="outline" disabled={busy} onClick={turnOff}>{L('Turn notifications off on this phone', 'اقفل الإشعارات على الموبايل ده')}</Button>}
            {compact && <button type="button" className="min-h-10 px-2 text-sm text-slate-500 underline" onClick={() => { localStorage.setItem('tn_app_card_hidden', '1'); setHidden(true) }}>{L('Later', 'بعدين')}</button>}
          </div>
          {pushOn && !compact && <p className="mt-1 text-xs text-emerald-700">{L('Notifications are on for this phone.', 'الإشعارات شغالة على الموبايل ده.')}</p>}
          {!compact && <p className="mt-1 text-xs text-slate-500"><Link href="/app" className="underline">{L('Steps for every phone', 'الخطوات لكل موبايل')}</Link></p>}
        </div>
      </div>
    </div>
  )
}
