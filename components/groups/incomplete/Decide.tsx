'use client'

/** The decision sheet of «incomplete groups»: merge now · wait until another day · start with this number (F15 29/11, 13/12). */

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import type { Into, Row } from './types'

export type Decision = { t: 'MERGE'; into: Into } | { t: 'POSTPONE' } | { t: 'FORCE' }

export function Decide({ row, kind, onClose }: { row: Row; kind: Decision; onClose: () => void }) {
  const qc = useQueryClient()
  const [date, setDate] = useState(row.expectedStartDate ?? '')
  const [reason, setReason] = useState('')
  const go = useMutation({
    mutationFn: () => {
      const body = kind.t === 'MERGE'
        ? { action: 'CANCEL', reason: `Merged into ${kind.into.label} · اتدمج في ${kind.into.label}${reason ? ` — ${reason}` : ''}`, choices: row.studentIds.map((studentId) => ({ studentId, action: 'MOVE', toGroupId: kind.into.id })) }
        : kind.t === 'POSTPONE' ? { action: 'EXPECTED', date, reason: reason || null } : { action: 'FORCE', reason }
      return fetchApi(`/api/groups/${row.id}/start`, { method: 'POST', body: JSON.stringify(body) })
    },
    onSuccess: () => { notify.success(L('Done', 'تم')); qc.invalidateQueries({ queryKey: ['incomplete-groups'] }); onClose() },
    onError: (e: Error) => notify.error(e.message),
  })
  const title = kind.t === 'MERGE' ? L(`Merge into ${kind.into.label}`, `ادمج في ${kind.into.label}`) : kind.t === 'POSTPONE' ? (row.gathering ? L('Wait more', 'استنى كمان') : L('Postpone the start', 'أجّل البداية')) : L('Start anyway', 'ابدأ برضه')
  return (
    <BottomSheet open onClose={onClose} title={title}>
      <div className="space-y-3 text-sm">
        {kind.t === 'MERGE' && (
          <p className="text-slate-700">{L(
            `The ${row.count} student(s) move to ${kind.into.label} (${kind.into.campus}${kind.into.teacher ? `, ${kind.into.teacher}` : ''}). Money paid goes to each family's wallet and pays the new invoice. Families, the instructor and staff are told. This group is cancelled.`,
            `الـ ${row.count} طلاب هيتنقلوا لـ ${kind.into.label} (${kind.into.campus}${kind.into.teacher ? `، ${kind.into.teacher}` : ''}). الفلوس اللي اتدفعت بتروح محفظة كل عيلة وبتدفع الفاتورة الجديدة. الأهالي والمدرب والموظفين بيتبلّغوا. والجروب ده بيتلغي.`)}
            {kind.into.held === 1 && <span className="mt-1 block text-amber-700">{L('That group already had 1 session: the moved students missed it (tell the instructor to help them catch up).', 'الجروب ده عمل حصة واحدة: الطلاب المنقولين فاتتهم (بلّغ المدرب يساعدهم يلحقوا).')}</span>}
          </p>
        )}
        {kind.t === 'POSTPONE' && (
          <label className="block space-y-1 font-medium text-slate-700">
            <span>{row.gathering ? L('Wait until', 'نستنى لحد') : L('New expected start', 'البداية المتوقعة الجديدة')}</span>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11" />
          </label>
        )}
        {kind.t === 'FORCE' && <p className="text-slate-700">{L(`Start with ${row.count} of ${row.min} students. The reason is kept in the change log.`, `يبدأ بـ ${row.count} من ${row.min} طلاب. السبب بيتسجل في سجل التغييرات.`)}</p>}
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={kind.t === 'FORCE' ? L('Why (required)', 'ليه (لازم)') : L('Note (optional)', 'ملاحظة (اختياري)')} maxLength={250} className="h-11" />
        <Button className="min-h-11 w-full" disabled={go.isPending || (kind.t === 'FORCE' && reason.trim().length < 3) || (kind.t === 'POSTPONE' && !date)} onClick={() => go.mutate()}>{title}</Button>
      </div>
    </BottomSheet>
  )
}
