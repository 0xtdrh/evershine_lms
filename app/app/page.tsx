'use client'
/**
 * Step 2 (owner 5/12): public page «download the TechNova app» — linked from the site, the sign-in page and the home card.
 * Android / computer: one button (the browser's own install offer). iPhone: Safari → Share → «Add to Home Screen» steps.
 * The app is the same system, so every update reaches it at once (no store).
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { BellRing, CheckCircle2, Download, Share, SquarePlus, Smartphone } from 'lucide-react'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { canOfferInstall, isInstalled, isIPhone, offerInstall, onInstallChange } from '@/components/pwa/install'

function View() {
  useI18n()
  const [, tick] = useState(0)
  const [ios, setIos] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => { setIos(isIPhone()); setDone(isInstalled()); return onInstallChange(() => tick((n) => n + 1)) }, [])
  const Step = ({ n, icon, text }: { n: number; icon: React.ReactNode; text: string }) => (
    <li className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-700">{n}</span><span className="text-slate-500">{icon}</span><span className="text-sm text-slate-800">{text}</span></li>
  )
  return (
    <main className="keep-light min-h-screen bg-slate-50 px-4 py-8">
      <div className="mx-auto max-w-md space-y-5">
        <div className="flex items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bglogo.png" alt="TechNova" className="h-9 w-auto" />
          <LanguageSwitch />
        </div>
        <div className="text-center">
          <span className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600 text-white"><Smartphone className="h-8 w-8" /></span>
          <h1 className="text-2xl font-bold text-slate-900">{L('TechNova app', 'تطبيق TechNova')}</h1>
          <p className="mt-1 text-sm text-slate-600">{L('Attendance, invoices, lessons and session reports on your phone — with instant notifications. Free, no store, always the latest version.', 'الحضور والفواتير والدروس وتقارير الحصص على موبايلك، وبإشعارات فورية. مجاني، من غير متجر، ودايمًا آخر نسخة.')}</p>
        </div>
        {done ? (
          <p className="flex items-center justify-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm font-medium text-emerald-800"><CheckCircle2 className="h-5 w-5" />{L('The app is already on this phone.', 'التطبيق متنزّل على الموبايل ده.')}</p>
        ) : ios ? (
          <div className="space-y-2">
            <p className="text-sm font-semibold text-slate-800">{L('On iPhone / iPad (in Safari):', 'على الآيفون / الآيباد (من Safari):')}</p>
            <ol className="space-y-2">
              <Step n={1} icon={<Share className="h-5 w-5" />} text={L('Tap the Share button at the bottom of Safari', 'دوس زرار المشاركة تحت في Safari')} />
              <Step n={2} icon={<SquarePlus className="h-5 w-5" />} text={L('Choose «Add to Home Screen»', 'اختار «إضافة إلى الشاشة الرئيسية»')} />
              <Step n={3} icon={<CheckCircle2 className="h-5 w-5" />} text={L('Tap «Add» — the TechNova icon appears on your home screen', 'دوس «إضافة» — أيقونة TechNova هتظهر على الشاشة')} />
              <Step n={4} icon={<BellRing className="h-5 w-5" />} text={L('Open it from the icon, sign in, and tap «Turn on notifications»', 'افتحه من الأيقونة، ادخل بحسابك، ودوس «شغّل الإشعارات»')} />
            </ol>
            <p className="text-xs text-slate-500">{L('On iPhone, notifications work only from the app added to the home screen (iOS 16.4 or newer).', 'على الآيفون الإشعارات بتشتغل بس من التطبيق المتضاف للشاشة الرئيسية (iOS 16.4 أو أحدث).')}</p>
          </div>
        ) : (
          <div className="space-y-2 text-center">
            <Button size="lg" className="w-full" onClick={async () => { if (canOfferInstall()) { if (await offerInstall()) setDone(true) } else tick((n) => n + 1) }}><Download className="me-2 h-5 w-5" />{L('Download the app', 'نزّل التطبيق')}</Button>
            {!canOfferInstall() && <p className="text-xs text-slate-500">{L('If nothing happens: open the browser menu (⋮) and choose «Install app» or «Add to Home screen».', 'لو مفيش حاجة حصلت: افتح قايمة المتصفح (⋮) واختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».')}</p>}
          </div>
        )}
        <div className="text-center"><Link href="/login" className="text-sm text-indigo-700 underline">{L('Sign in', 'تسجيل الدخول')}</Link></div>
      </div>
    </main>
  )
}

export default function AppPage() {
  return <I18nProvider><View /></I18nProvider>
}
