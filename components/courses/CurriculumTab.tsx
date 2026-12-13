'use client'

/** Curriculum of each level: its state, and one press to its lessons. */
import Link from 'next/link'
import { L } from '@/lib/i18n/client'
import { StatusPill } from '@/components/ui/status-pill'
import { ChevronLeft } from 'lucide-react'
import type { HubItem } from '@/lib/courses/hub-engine'
import { Panel } from './parts'
import { AR_NOUN, arCount } from './text'

export function CurriculumTab({ item }: { item: HubItem }) {
  return (
    <div className="space-y-4">
      {item.courses.map((c) => (
        <Panel key={c.id} testId="hub-curriculum" title={item.courses.length > 1 ? c.name : L('Curriculum of each level', 'منهج كل مستوى')}>
          <ul className="divide-y divide-slate-100">
            {item.levels.filter((l) => l.subjectId === c.id && l.isActive).map((l) => {
              const k = l.curriculum
              return (
                <li key={l.id}>
                  <Link href={`/dashboard/curriculum/level/${l.id}`} className="flex min-h-14 items-center justify-between gap-2 rounded-lg px-1 py-2 text-sm hover:bg-slate-50">
                    <span className="min-w-0">
                      <b className="block text-slate-900">{l.name}</b>
                      <span className="text-slate-500">{k.published != null ? L(`${k.lessons} lessons`, arCount(k.lessons, AR_NOUN.lesson)) : L('No lessons for students yet', 'لسه مفيش دروس للطلاب')}</span>
                    </span>
                    <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                      {k.published != null && <StatusPill tone="good">{L('Published', 'منشور')}</StatusPill>}
                      {k.review && <StatusPill tone="wait">{L('In review', 'بيتراجع')}</StatusPill>}
                      {k.draft && <StatusPill tone="new">{L('Draft', 'مسودة')}</StatusPill>}
                      {k.published == null && !k.review && !k.draft && <StatusPill tone="off">{L('Not started', 'لسه')}</StatusPill>}
                      <ChevronLeft className="h-4 w-4 text-slate-400 ltr:rotate-180" />
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
          {!item.levels.some((l) => l.subjectId === c.id && l.isActive) && <p className="py-4 text-sm text-slate-500">{L('Add the levels first.', 'ضيف المستويات الأول.')}</p>}
        </Panel>
      ))}
    </div>
  )
}
