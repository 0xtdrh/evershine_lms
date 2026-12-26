'use client'

/**
 * «أولادي» tab «مستواه» (owner 9/12): progress compared with the child only (S609), homework, videos, activities,
 * the child's works (S611), reports (S608), declared results and the passport. Learning switched off (X13) → one line (S617).
 */

import { DailyCard } from '@/components/daily/DailyCard'
import { NovaCard } from '@/components/nova/NovaCard'
import Link from 'next/link'
import { L } from '@/lib/i18n/client'
import { ProgressTrendCard } from '@/components/portal/ProgressTrendCard'
import { StudyDays } from '@/components/study/StudyDays'
import { ChildLinkCard } from '@/components/study/ChildLinkCard'
import { HomeworkList } from '@/components/assignments/HomeworkList'
import { StudentWatchCard } from '@/components/videos/StudentWatchCard'
import { ActivitiesList } from '@/components/portal/ActivitiesList'
import { StudentReportsList } from '@/components/reports/StudentReportsList'
import { BookMarked, ImageIcon } from 'lucide-react'
import type { ChildKid } from './ChildCard'
import { DeclaredResults } from './DeclaredResults'
import { Hidden } from './Hidden'

const row = 'flex min-h-12 items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800'

export function LevelTab({ k }: { k: ChildKid }) {
  if (!k.areas.learning) return <Hidden />
  return (
    <div className="space-y-3">
      <ProgressTrendCard studentId={k.id} tip={k.tip} />
      <StudyDays studentId={k.id} />
      <NovaCard studentId={k.id} />
      <DailyCard studentId={k.id} />
      <section className="space-y-2">
        <h3 className="text-sm font-bold text-slate-900">{L('Homework', 'الواجبات')}</h3>
        <HomeworkList studentId={k.id} enabled />
      </section>
      <StudentWatchCard studentId={k.id} />
      <StudentReportsList studentId={k.id} family />
      {k.areas.media && (
        <Link href={`/dashboard/profile?s=${k.id}&tab=works`} className={row} data-testid="child-works">
          <span className="flex items-center gap-2"><ImageIcon className="h-4 w-4 text-sky-700" aria-hidden />{L(`${k.firstName}'s works`, `شغل ${k.firstName}`)}</span>
          <span className="text-xs text-sky-700">{L('Open', 'افتح')}</span>
        </Link>
      )}
      <Link href={`/dashboard/passport?s=${k.id}`} className={row}>
        <span className="flex items-center gap-2"><BookMarked className="h-4 w-4 text-sky-700" aria-hidden />{L('Passport & stamps', 'الجواز والأختام')}{k.newStamps ? <span className="rounded-full bg-violet-50 px-2 py-0.5 text-xs text-violet-700">{L(`${k.newStamps} new`, `${k.newStamps} جديد`)}</span> : null}</span>
        <span className="text-xs text-sky-700">{L('Open', 'افتح')}</span>
      </Link>
      <details className="rounded-2xl border border-slate-200 bg-white p-3">
        <summary className="cursor-pointer text-sm font-bold text-slate-900">🎬 {L('Interactive activities', 'الأنشطة التفاعلية')}</summary>
        <div className="mt-2"><ActivitiesList studentId={k.id} enabled /></div>
      </details>
      <ChildLinkCard studentId={k.id} name={k.firstName} />
      <DeclaredResults studentId={k.id} />
    </div>
  )
}
