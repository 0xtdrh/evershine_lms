'use client'

/** 6-6: a published test (/t/<slug>) — no sign-in; one question per screen; result card + best groups. */
import { use, useEffect } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { TestPlayer } from '@/components/tests/TestPlayer'

function View({ slug }: { slug: string }) {
  useI18n()
  const { data, isLoading, error } = useQuery({ queryKey: ['public-test', slug], queryFn: () => fetchApi<Parameters<typeof TestPlayer>[0]['cover']>(`/api/public/tests/${slug}`), retry: false })
  useEffect(() => { if (data) document.title = `${L(data.titleEn || data.titleAr, data.titleAr || data.titleEn)} · TechNova` }, [data])
  return (
    <div className="keep-light min-h-screen bg-gradient-to-b from-indigo-50 via-slate-50 to-amber-50 px-4 pb-10 pt-4">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="TechNova">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/brand/bglogo.png" alt="TechNova" className="h-14 w-auto sm:h-16" /></Link>
          <LanguageSwitch />
        </div>
        {isLoading && <div className="h-64 animate-pulse rounded-3xl bg-white" />}
        {error && !data && <p className="rounded-3xl bg-white p-8 text-center text-slate-600">{L('This test is not open.', 'الاختبار ده مش متاح.')}</p>}
        {data && <TestPlayer cover={data} />}
      </div>
    </div>
  )
}

export default function TestPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  return <I18nProvider defaults={{ staff: 'ar', portal: 'ar' }}><View slug={slug} /></I18nProvider>
}
