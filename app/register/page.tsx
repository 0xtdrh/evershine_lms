'use client'

/**
 * 6-1-ب (owner 1/12): the fast registration for the website — 3 screens (who? → what and when? → confirm).
 * A signed-in family registers its own children (no parent fields). Registration د1 (owner 6/12): a visitor makes the
 * account first (/signup, then back here with the same link) or asks for a call (RegisterStart). ?course=<listing slug> opens one course, ?src= is the campaign source.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { SpotlightBar } from '@/components/spotlight/SpotlightView'
import { RegisterWizard } from '@/components/register/RegisterWizard'
import { RegisterStart } from '@/components/register/RegisterStart'
import { useRegisterTexts } from '@/components/register/useRegisterTexts'

function View() {
  useI18n()
  const { t } = useRegisterTexts()
  const [mode, setMode] = useState<'PUBLIC' | 'FAMILY' | null>(null)
  const [slug, setSlug] = useState<string | null>(null)
  useEffect(() => {
    document.title = `${L('Register', 'التسجيل')} · TechNova`
    setSlug(new URLSearchParams(window.location.search).get('course'))
    fetch('/api/auth/session').then((r) => r.json()).then((s) => setMode(['PARENT', 'GUARDIAN'].includes(s?.user?.role) ? 'FAMILY' : 'PUBLIC')).catch(() => setMode('PUBLIC'))
  }, [])
  return (
    <div className="keep-light min-h-screen bg-gradient-to-b from-indigo-50 via-slate-50 to-slate-50 px-4 pb-10 pt-4">
      <div className="mx-auto max-w-xl space-y-4">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="TechNova">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/brand/bglogo.png" alt="TechNova" className="h-14 w-auto sm:h-16" /></Link>
          <LanguageSwitch />
        </div>
        <SpotlightBar placement="SITE_BAR" />
        <header className="space-y-1">
          <h1 className="text-2xl font-bold text-slate-900">{t('title')}</h1>
          <p className="text-slate-600">{t('subtitle')}</p>
        </header>
        {/* Registration د1 (owner 6/12): a visitor makes the account first (or asks for a call); the 3 screens are for signed-in families */}
        {/* S2546: on a slow phone the page was a title over an empty screen for several seconds */}
        {!mode && <div className="space-y-3" role="status" aria-label={L('Loading…', 'بيحمّل…')}>{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-2xl bg-slate-200/70" />)}</div>}
        {mode === 'PUBLIC' && <RegisterStart />}
        {mode === 'FAMILY' && <RegisterWizard mode={mode} slug={slug} />}
      </div>
    </div>
  )
}

export default function RegisterPage() {
  return <I18nProvider defaults={{ staff: 'ar', portal: 'ar' }}><View /></I18nProvider>
}
