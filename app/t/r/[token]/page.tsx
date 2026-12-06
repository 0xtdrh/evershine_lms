'use client'

/** 6-6 (S128): a shared result card — the outcome, the child's first name, TechNova's logo; «take the test too» + «register». */
import { use } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { ResultCard, type Result } from '@/components/tests/TestPlayer'

function View({ token }: { token: string }) {
  useI18n()
  const { data, isLoading, error } = useQuery({ queryKey: ['test-result', token], queryFn: () => fetchApi<Result>(`/api/public/tests/attempt/${token}`), retry: false })
  return (
    <div className="keep-light min-h-screen bg-gradient-to-b from-indigo-50 via-slate-50 to-amber-50 px-4 pb-10 pt-4">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex justify-end"><LanguageSwitch /></div>
        {isLoading && <div className="h-64 animate-pulse rounded-3xl bg-white" />}
        {error && !data && <p className="rounded-3xl bg-white p-8 text-center text-slate-600">{L('Not found.', 'مش موجود.')}</p>}
        {data && <>
          <ResultCard r={data} />
          {data.refCode && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-center text-sm text-amber-900">{L('Registering? Give this code: ', 'هتسجّل؟ قول الكود ده: ')}<b dir="ltr">{data.refCode}</b></p>}
          <Link href={`/t/${data.slug}?src=share`} className="flex min-h-12 items-center justify-center rounded-2xl border-2 border-indigo-200 bg-white font-bold text-indigo-700">{L('Take the test for your child too', 'اعمل الاختبار لابنك انت كمان')}</Link>
        </>}
      </div>
    </div>
  )
}

export default function SharedResultPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  return <I18nProvider defaults={{ staff: 'ar', portal: 'ar' }}><View token={token} /></I18nProvider>
}
