'use client'

/**
 * «عيلتي والحجز» (owner 9/12, «أولادي» piece 2): the family account — add a child, book a course, the courses that suit
 * each child, the other parent. It used to sit at the bottom of «أولادي»; now it is its own page, opened from «المزيد».
 * Old links (?book=, ?group=, ?welcome=1, ?person=) are read by FamilyAccountCard itself.
 */

import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { L, useI18n } from '@/lib/i18n/client'
import { AccessDenied } from '@/components/AccessDenied'
import { FamilyAccountCard } from '@/components/portal/FamilyAccountCard'
import { ArrowRight, Users } from 'lucide-react'

export default function MyFamilyPage() {
  const { dir } = useI18n()
  const { data: session, status } = useSession()
  if (status === 'loading') return null
  const role = session?.user?.role
  if (role !== 'PARENT' && role !== 'GUARDIAN') return <AccessDenied title={L('My family', 'عيلتي')} message={L('For parents only.', 'لولي الأمر بس.')} />
  return (
    <div className="mx-auto max-w-2xl space-y-4" dir={dir}>
      <div className="flex items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Users className="h-6 w-6 text-sky-700" aria-hidden />{L('My family & booking', 'عيلتي والحجز')}</h1>
        <Link href="/dashboard/more" className="inline-flex min-h-10 items-center gap-1 text-sm text-slate-600"><ArrowRight className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" aria-hidden />{L('More', 'المزيد')}</Link>
      </div>
      <FamilyAccountCard />
    </div>
  )
}
