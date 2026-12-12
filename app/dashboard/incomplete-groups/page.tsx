'use client'

/**
 * F15 (owner 14/11 + 29/11): «الجروبات اللي مش كاملة». Every group that has not started and is under its minimum, with
 * the decision buttons: merge now into the nearest group (manager / branch manager), postpone, start anyway, or open it.
 */

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { UsersRound } from 'lucide-react'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'

interface Into { id: string; label: string; campus: string; teacher: string | null; count: number; free: number | null; held: number; sameBranch: boolean }
interface Row { id: string; name: string; branch: string; level: string; month: number; nextMonth: boolean; count: number; min: number | null; missing: number; expectedStartDate: string | null; firstSession: string | null; startAnywayAllowed: boolean; waiting: number; mergeInto: Into[]; studentIds: string[] }

const day = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—')

function Decide({ row, kind, onClose }: { row: Row; kind: { t: 'MERGE'; into: Into } | { t: 'POSTPONE' } | { t: 'FORCE' }; onClose: () => void }) {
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
  const title = kind.t === 'MERGE' ? L(`Merge into ${kind.into.label}`, `ادمج في ${kind.into.label}`) : kind.t === 'POSTPONE' ? L('Postpone the start', 'أجّل البداية') : L('Start anyway', 'ابدأ برضه')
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
        {kind.t === 'POSTPONE' && <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11" aria-label={L('New expected start', 'البداية المتوقعة الجديدة')} />}
        {kind.t === 'FORCE' && <p className="text-slate-700">{L(`Start with ${row.count} of ${row.min} students. The reason is kept in the change log.`, `يبدأ بـ ${row.count} من ${row.min} طلاب. السبب بيتسجل في سجل التغييرات.`)}</p>}
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={kind.t === 'FORCE' ? L('Why (required)', 'ليه (لازم)') : L('Note (optional)', 'ملاحظة (اختياري)')} maxLength={250} className="h-11" />
        <Button className="min-h-11 w-full" disabled={go.isPending || (kind.t === 'FORCE' && reason.trim().length < 3) || (kind.t === 'POSTPONE' && !date)} onClick={() => go.mutate()}>{title}</Button>
      </div>
    </BottomSheet>
  )
}

export default function IncompleteGroupsPage() {
  const { dir } = useI18n()
  const { can, ready } = useMyPermissions()
  const { data, isLoading } = useQuery({ queryKey: ['incomplete-groups'], queryFn: () => fetchApi<Row[]>('/api/groups/incomplete'), enabled: ready })
  const [open, setOpen] = useState<{ row: Row; kind: { t: 'MERGE'; into: Into } | { t: 'POSTPONE' } | { t: 'FORCE' } } | null>(null)
  if (!ready) return <PageSkeleton variant="cards" rows={3} />
  if (!can('class_sections', 'read') || !can('group_start', 'read')) return <AccessDenied title={L('Incomplete groups', 'الجروبات اللي مش كاملة')} message={L('You do not have access to groups.', 'مش عندك صلاحية للجروبات.')} />
  return (
    <div className="mx-auto max-w-3xl space-y-4" dir={dir}>
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><UsersRound className="h-7 w-7 text-[#1E7FA0]" aria-hidden /> {L('Incomplete groups', 'الجروبات اللي مش كاملة')}</h1>
        <p className="mt-1 text-sm text-slate-600">{L('Groups that have not started and still miss students (new groups and next months).', 'جروبات لسه مابدأتش وناقصها طلاب (جروبات جديدة وشهور جاية).')}</p>
      </div>
      {isLoading && <PageSkeleton variant="cards" rows={3} title={false} />}
      {data && !data.length && <Card><CardContent className="py-8 text-center text-sm text-slate-500">{L('Every group has its minimum. 👏', 'كل الجروبات مكملة العدد. 👏')}</CardContent></Card>}
      {data?.map((r) => (
        <Card key={r.id}><CardContent className="space-y-3 pt-4 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <Link href={`/dashboard/groups?group=${r.id}`} className="block truncate font-semibold text-slate-900 underline-offset-2 hover:underline">{r.name}</Link>
              <p className="text-xs text-slate-500">{[r.level, r.branch, r.nextMonth ? L(`month ${r.month}`, `الشهر ${r.month}`) : L('new group', 'جروب جديد')].filter(Boolean).join(' · ')}</p>
            </div>
            <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">{L(`${r.count} of ${r.min} · missing ${r.missing}`, `${r.count} من ${r.min} · ناقص ${r.missing}`)}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
            <p>{L('Expected start', 'البداية المتوقعة')}: <b className="text-slate-800">{day(r.expectedStartDate ?? r.firstSession)}</b></p>
            <p>{L('Waiting list', 'قايمة الانتظار')}: <Link href="/dashboard/waiting-list" className="font-semibold text-[#1E7FA0] underline">{r.waiting}</Link></p>
          </div>
          {r.mergeInto.length > 0 ? (
            <div className="space-y-1">
              <p className="text-xs font-medium text-slate-700">{L('Can join now:', 'ممكن يدخلوا دلوقتي:')}</p>
              {r.mergeInto.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-2">
                  <span className="min-w-0 text-xs"><b className="text-slate-900">{m.label}</b> · {m.campus}{m.teacher ? ` · ${m.teacher}` : ''} · {L(`${m.count} student(s)`, arCount(m.count, AR_NOUN.student))}{m.held ? L(' · 1 session done', ' · عمل حصة') : ''}</span>
                  {can('group_start', 'delete') && <Button size="sm" className="min-h-9" onClick={() => setOpen({ row: r, kind: { t: 'MERGE', into: m } })}>{L('Merge now', 'ادمج دلوقتي')}</Button>}
                </div>
              ))}
            </div>
          ) : <p className="text-xs text-slate-500">{L('No group of the same level and month has room right now.', 'مفيش جروب من نفس المستوى والشهر فيه مكان دلوقتي.')}</p>}
          <div className="flex flex-wrap gap-2">
            {can('group_start', 'update') && <Button variant="outline" className="min-h-10 flex-1" onClick={() => setOpen({ row: r, kind: { t: 'POSTPONE' } })}>{L('Postpone', 'أجّل')}</Button>}
            {r.startAnywayAllowed && can('group_start', 'approve') && <Button variant="outline" className="min-h-10 flex-1" onClick={() => setOpen({ row: r, kind: { t: 'FORCE' } })}>{L('Start anyway', 'ابدأ برضه')}</Button>}
            <Button asChild variant="ghost" className="min-h-10 flex-1"><Link href={`/dashboard/groups?group=${r.id}`}>{L('Open / cancel', 'افتح / الغي')}</Link></Button>
          </div>
        </CardContent></Card>
      ))}
      {open && <Decide row={open.row} kind={open.kind} onClose={() => setOpen(null)} />}
    </div>
  )
}
