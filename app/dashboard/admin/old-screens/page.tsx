'use client'

/**
 * S317 (screens batch 2, owner 4/12): the old template screens are out of the menu; Super Admin opens them from here
 * (Settings → Old screens). Nothing is deleted (owner 5/12: keep them, Super Admin only).
 */
import { ICONS } from '@/lib/ui/icons'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { Archive } from 'lucide-react'
import { LEGACY_LINKS } from '@/lib/navigation/sections'
import { navLabel } from '@/lib/i18n/nav'
import { L, useI18n } from '@/lib/i18n/client'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'

export default function OldScreensPage() {
  const { locale } = useI18n()
  const role = useSession().data?.user?.role
  return (
    <PageFrame width="max-w-3xl">
      <PageHeader icon={ICONS.archive} title={L('Old screens', 'الشاشات القديمة')}
        help={L('Template screens that newer TechNova screens replaced. Kept, not in the menu.', 'شاشات القالب القديم اللي اتعمل بدالها شاشات TechNova. موجودة، بس مش في القايمة.')} />
      {role && role !== 'SUPER_ADMIN' ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{L('For the Super Admin only.', 'للسوبر أدمن بس.')}</p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2" data-testid="old-screens">
          {LEGACY_LINKS.map((l) => (
            <Link key={l.name} href={l.href} className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 hover:bg-slate-50">
              {navLabel(l.name, locale)}
            </Link>
          ))}
        </div>
      )}
    </PageFrame>
  )
}
