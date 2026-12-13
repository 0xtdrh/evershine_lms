'use client'

/** Ways to learn: which ways and places are open, then the recorded and One-to-One prices of this course's levels. */
import { useState } from 'react'
import { L } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { DeliveryPanel } from '@/components/delivery/DeliveryPanel'
import { RecordedCatalogue } from '@/components/recorded/RecordedCatalogue'
import { OneToOnePrices } from '@/components/one-to-one/OneToOnePrices'
import type { HubAccess, HubItem } from '@/lib/courses/hub-engine'
import { Panel } from './parts'

export function WaysTab({ item, access }: { item: HubItem; access: HubAccess }) {
  const { can, allPlaces } = useMyPermissions()
  const levels = item.levels.filter((l) => l.isActive)
  // one course inside the track = one panel for the whole course; a level may still differ
  const whole = item.kind === 'TRACK' && item.courses.length !== 1 ? { kind: 'TRACK' as const, id: item.id } : { kind: 'COURSE' as const, id: item.courses[0]?.id ?? item.id }
  const [scope, setScope] = useState('')
  const pick = scope ? { kind: 'LEVEL' as const, id: scope } : whole
  const ids = levels.map((l) => l.id)
  return (
    <div className="space-y-4">
      {access.levels && (
        <Panel title={L('Branch, live online, recorded', 'الفرع واللايف والمسجّل')} testId="hub-ways">
          <select aria-label={L('For', 'على')} className="mb-3 h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm sm:max-w-xs" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">{L('The whole course', 'الكورس كله')}</option>
            {levels.map((l) => <option key={l.id} value={l.id}>{item.courses.length > 1 ? `${l.course} · ${l.name}` : l.name}</option>)}
          </select>
          <DeliveryPanel key={`${pick.kind}:${pick.id}`} kind={pick.kind} id={pick.id} canEdit={can(pick.kind === 'COURSE' ? 'subject_offerings' : 'class_sections', 'update')} />
        </Panel>
      )}
      {access.recorded && ids.length > 0 && <Panel title={L('Recorded course', 'الكورس المسجّل')} testId="hub-recorded"><RecordedCatalogue levelIds={ids} canEdit={allPlaces && can('recorded_courses', 'update')} /></Panel>}
      {access.oneToOne && ids.length > 0 && <Panel title="One-to-One" testId="hub-one-to-one"><OneToOnePrices levelIds={ids} canEdit={can('one_to_one', 'update')} /></Panel>}
    </div>
  )
}
