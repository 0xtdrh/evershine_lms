'use client'

/** LMS L4: one quiz for a student (or a parent: ?s=<childId>, results only). */

import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import { useI18n } from '@/lib/i18n/client'
import { QuizPlayer } from '@/components/quizzes/QuizPlayer'
import { FeeLockCard } from '@/components/lessons/FeeLockCard'
import { ArrowLeft } from 'lucide-react'

export default function MyQuizPage() {
  const { blockId } = useParams<{ blockId: string }>()
  const q = useSearchParams()
  const { t, dir } = useI18n()
  return (
    <div className="space-y-4 print:hidden" dir={dir}>
      <Link href="/dashboard/learning?tab=quizzes" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"><ArrowLeft className="h-3 w-3 rtl:rotate-180" /> {t('qz.myQuizzes')}</Link>
      <FeeLockCard studentId={q.get('s')} />
      <QuizPlayer key={`${q.get('g')}/${blockId}/${q.get('s')}`} groupId={q.get('g') ?? ''} blockId={blockId} studentId={q.get('s')} />
    </div>
  )
}
