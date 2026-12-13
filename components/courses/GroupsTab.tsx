'use client'

/** The running groups of the course, each opens its own page. */
import Link from 'next/link'
import { L, dayName } from '@/lib/i18n/client'
import { Plus } from 'lucide-react'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import type { HubDetail } from '@/lib/courses/hub-engine'
import { Panel, soft } from './parts'
import { AR_NOUN, arCount } from './text'

export function GroupsTab({ groups }: { groups: HubDetail['groups'] }) {
  const { can } = useMyPermissions()
  return (
    <Panel testId="hub-groups" title={L('Running groups', 'الجروبات الشغالة')} action={can('class_sections', 'create') && <Link href="/dashboard/groups?create=1" className={soft}><Plus className="h-4 w-4" />{L('Group', 'جروب')}</Link>}>
      {!groups.length && <p className="py-4 text-sm text-slate-500">{L('No running group yet.', 'لسه مفيش جروب شغال.')}</p>}
      <ul className="divide-y divide-slate-100">
        {groups.map((g) => (
          <li key={g.id}>
            <Link href={`/dashboard/groups?group=${g.id}`} className="flex min-h-14 items-center justify-between gap-3 rounded-lg px-1 py-2 text-sm hover:bg-slate-50">
              <span className="min-w-0"><b className="block text-slate-900">{g.name}</b><span className="text-slate-500">{[g.level, g.place, g.slots.map((s) => `${dayName(s.dayOfWeek)} ${s.time}`).join('، ')].filter(Boolean).join(' · ')}</span></span>
              <span className="shrink-0 font-semibold text-slate-700">{g.max ? L(`${g.students} of ${g.max}`, `${g.students} من ${g.max}`) : L(`${g.students} student(s)`, arCount(g.students, AR_NOUN.student))}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
