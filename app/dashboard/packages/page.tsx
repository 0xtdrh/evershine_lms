'use client'

/** Packages batch (S580): catalog, ready packages, discount rules and «what sells» for partner bodies. Needs partners:read. */
import Link from 'next/link'
import { ArrowLeft, Boxes } from 'lucide-react'
import { PackagesCentre } from '@/components/packages/PackagesCentre'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L, useI18n } from '@/lib/i18n/client'

export default function PackagesPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  if (ready && !can('partners', 'read')) return <p className="p-6 text-sm text-slate-600">{L('You do not have access to this page.', 'مالكش صلاحية على الصفحة دي.')}</p>
  return (
    <div className="space-y-4">
      <Link href="/dashboard/partners" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />{L('Partners', 'الشركاء')}</Link>
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Boxes className="h-5 w-5 text-indigo-600" />{L('Packages & catalog', 'الباقات والكتالوج')}</h1>
        <p className="text-sm text-slate-500">{L('What we sell to partner bodies: pieces, prices, ready packages and discounts.', 'اللي بنبيعه للجهات الشريكة: القطع والأسعار والباقات الجاهزة والخصومات.')}</p>
      </div>
      <PackagesCentre />
    </div>
  )
}
