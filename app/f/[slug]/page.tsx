'use client'

/**
 * 6-1 forms: the public page of a form — /f/<slug> (also opened by the short link /s/<code> and the QR).
 * Anyone, unless the form is for signed-in families / staff. Mobile first, Arabic and English, light colours always.
 */
import { use, useEffect } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Lock } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { FormRunner, type PublicForm } from '@/components/forms/FormRunner'
import type { Prefill } from '@/components/forms/FieldInput'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { SpotlightBar } from '@/components/spotlight/SpotlightView'

type Open = {
  form: PublicForm
  state: { open: true } | { open: false; reason: string; en: string; ar: string }
  brand?: { name: string; logo: string } | null
  needsSignIn: boolean; allowed: boolean; placesLeft: number | null; prefill: Prefill
}

function View({ slug }: { slug: string }) {
  useI18n()
  const { data, isLoading, error } = useQuery({ queryKey: ['public-form', slug], queryFn: () => fetchApi<Open>(`/api/public/forms/${slug}`), retry: false, staleTime: 60_000 })
  const kids = data?.form.theme === 'KIDS'
  useEffect(() => { if (data) document.title = `${L(data.form.titleEn || data.form.titleAr, data.form.titleAr || data.form.titleEn)} · TechNova` }, [data])
  return (
    <div className={`keep-light min-h-screen px-4 pb-6 pt-4 ${kids ? 'bg-gradient-to-b from-amber-50 via-pink-50 to-indigo-50' : 'bg-slate-50'}`}>
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="TechNova">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/brand/bglogo.png" alt="TechNova" className="h-14 w-auto sm:h-16" /></Link>
          {/* S133: the partner's logo beside ours on a form of its place */}
          {data?.brand && <span className="flex items-center gap-2 text-xs text-slate-500">{L('with', 'مع')}{/* eslint-disable-next-line @next/next/no-img-element */}<img src={data.brand.logo} alt={data.brand.name} className="h-12 w-auto max-w-[120px] object-contain" data-testid="form-partner-logo" /></span>}
          <LanguageSwitch />
        </div>
        <SpotlightBar placement="SITE_BAR" />
        {isLoading && <PageSkeleton variant="form" rows={4} />}
        {error && !data && (
          <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center text-slate-600">{L('This form was not found.', 'الفورم ده مش موجود.')}</div>
        )}
        {data && (
          <>
            <header className="space-y-1">
              <h1 className={`font-bold text-slate-900 ${kids ? 'text-3xl' : 'text-2xl'}`}>{L(data.form.titleEn || data.form.titleAr, data.form.titleAr || data.form.titleEn)}</h1>
              {(data.form.introEn || data.form.introAr) && <p className="whitespace-pre-line text-slate-600">{L(data.form.introEn || data.form.introAr || '', data.form.introAr || data.form.introEn || '')}</p>}
            </header>
            {data.state.open === false ? (
              <div className="rounded-3xl border border-amber-200 bg-amber-50 p-6 text-center font-semibold text-amber-900">{L(data.state.en, data.state.ar)}</div>
            ) : data.needsSignIn ? (
              <div className="space-y-3 rounded-3xl border border-slate-200 bg-white p-6 text-center">
                <Lock className="mx-auto h-10 w-10 text-indigo-500" />
                <p className="text-slate-700">{L('Sign in with your family account to fill this form.', 'ادخل بحساب العيلة علشان تملا الفورم ده.')}</p>
                <a href={`/login?callbackUrl=${encodeURIComponent(`/f/${slug}`)}`} className="inline-flex min-h-12 items-center justify-center rounded-xl bg-indigo-600 px-6 font-semibold text-white">{L('Sign in', 'ادخل')}</a>
              </div>
            ) : !data.allowed ? (
              <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center text-slate-700">{L('This form is not for your account.', 'الفورم ده مش لحسابك.')}</div>
            ) : (
              <FormRunner form={data.form} prefill={data.prefill} placesLeft={data.placesLeft} />
            )}
          </>
        )}
        <p className="pt-2 text-center text-xs text-slate-400">TechNova · <Link href="/policies" className="underline">{L('Policies', 'السياسات')}</Link></p>
      </div>
    </div>
  )
}

export default function FormPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  return <I18nProvider><View slug={slug} /></I18nProvider>
}
