'use client'

/** Packages batch (S580): printable package for a partner body (TechNova logo, A4), outside the dashboard so it prints clean. Shows only what the body may read. */
import { use } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch } from '@/lib/i18n/client'
import { PackageSheet, type SheetPackage } from '@/components/packages/PackageSheet'
import { PaperFoot } from '@/components/prints/PaperFoot'

function View({ id }: { id: string }) {
  const { data: p, error } = useQuery({ queryKey: ['package', id], queryFn: () => fetchApi<SheetPackage & { partner: string }>(`/api/packages/${id}`) })
  return (
    <div className="keep-light min-h-screen bg-gray-100 py-6 print:bg-white print:py-0">
      <style>{'@media print { @page { size: A4; margin: 12mm; } body { background: #fff; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-3xl justify-center gap-2 px-4 print:hidden">
        <Button onClick={() => window.print()}><Printer className="me-2 h-4 w-4" />{L('Print / save as PDF', 'اطبع / احفظ PDF')}</Button>
        <LanguageSwitch />
      </div>
      {error && <p className="text-center text-sm text-rose-600">{(error as Error).message}</p>}
      {p && (
        <article data-document-page className="mx-auto max-w-3xl space-y-5 bg-white p-8 shadow print:max-w-none print:p-0 print:shadow-none">
          <header className="flex items-start justify-between gap-4 border-b-2 border-indigo-600 pb-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/bglogo.png" alt="TechNova" className="h-16 w-auto" />
            <div className="text-end">
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">{L('Package offer', 'عرض باقة')}</p>
              <p className="text-sm text-slate-600">{L('To', 'إلى')}: <b className="text-slate-900">{p.partner}</b></p>
            </div>
          </header>
          <PackageSheet p={p} />
          <PaperFoot paper="package" />
          <footer className="border-t border-slate-200 pt-3 text-xs text-slate-500">{L('Prices in Egyptian pounds. This offer becomes an agreement once accepted.', 'الأسعار بالجنيه المصري. العرض بيبقى اتفاق بعد الموافقة عليه.')}</footer>
        </article>
      )}
    </div>
  )
}

export default function PackagePrintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return <I18nProvider defaults={{ staff: 'ar', portal: 'ar' }}><View id={id} /></I18nProvider>
}
