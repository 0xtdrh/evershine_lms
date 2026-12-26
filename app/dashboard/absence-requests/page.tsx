'use client'

import { saveAskingClash } from '@/lib/clash-client'
import { ICONS } from '@/lib/ui/icons'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { CalendarOff } from 'lucide-react'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { FilterBar } from '@/components/ui/filter-bar'
import { useUrlFilters } from '@/hooks/use-url-filters'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi, fetchPaginatedApi, ApiError } from '@/lib/api-client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { notify } from '@/lib/notify'
import { askText } from '@/components/ui/confirm-dialog'
import { Loader2, Clock, AlertTriangle } from 'lucide-react'
import { statusName } from '@/lib/i18n/status'
import { cairoToday } from '@/lib/dates/cairo'
import { sessionDay } from '@/lib/dates/session-day'
import { L, useI18n } from '@/lib/i18n/client'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { StaffAbsenceForm } from '@/components/teachers/StaffAbsenceForm'

function apiErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    if (err.hasFieldErrors) return err.fieldErrors[0].message
    return err.message
  }
  return err instanceof Error ? err.message : fallback
}

interface AbsenceRow {
  id: string
  date: string
  scope: 'FULL_DAY' | 'SINGLE_SESSION'
  reason: string
  isForceMajeure: boolean
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
  requestedAt: string
  teacher: { id: string; firstName: string; lastName: string }
  classSection: { id: string; className: string; sectionName: string } | null
  substitutes: { id: string; status: string; substituteTeacher: { firstName: string; lastName: string } }[]
}

interface SuggestionGroup {
  classSectionId: string
  groupLabel: string
  time: string
  courseName: string | null
  levelName: string | null
  candidates: { id: string; name: string }[]
  existingAssignment: { substituteTeacherId: string; status: string } | null
}

function isUrgent(row: AbsenceRow): boolean {
  if (row.status !== 'PENDING') return false
  const hoursSinceRequest = (Date.now() - new Date(row.requestedAt).getTime()) / (1000 * 60 * 60)
  // Rough heuristic: still pending and requested date is today or tomorrow.
  const hoursUntilDate = (new Date(row.date).getTime() - Date.now()) / (1000 * 60 * 60)
  return hoursUntilDate < 24 && hoursUntilDate > -24
}

/** S2570: «pick one yourself» had nowhere to pick from — the manager was stuck between «go on» and «cancel». */
function PickInstructor({ disabled, absentId, onPick }: { disabled: boolean; absentId?: string; onPick: (teacherId: string) => void }) {
  const [id, setId] = useState('')
  const { data } = useQuery({
    queryKey: ['substitute-any-teacher'],
    queryFn: () => fetchPaginatedApi<{ id: string; firstName: string; lastName: string }>('/api/teachers?limit=100&isActive=true'),
  })
  return (
    <div className="flex gap-2">
      <select value={id} onChange={(e) => setId(e.target.value)} aria-label={L('Instructor', 'المدرب')} className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-2 text-sm">
        <option value="">{L('Choose an instructor…', 'اختار مدرب…')}</option>
        {(data?.data ?? []).filter((t) => t.id !== absentId).map((t) => <option key={t.id} value={t.id}>{t.firstName} {t.lastName}</option>)}
      </select>
      <Button size="sm" className="h-10" disabled={!id || disabled} onClick={() => onPick(id)}>{L('Ask', 'اطلب منه')}</Button>
    </div>
  )
}

export default function AbsenceRequestsPage() {
  useI18n() // re-render on a language switch
  const { can } = useMyPermissions()
  const role = useSession().data?.user?.role
  const queryClient = useQueryClient()
  // S110: filters in the link (status, search by instructor, type, urgent only, dates)
  const [f, setF, resetF] = useUrlFilters({ status: 'PENDING', q: '', scope: '', urgent: '', from: '', to: '' })
  const tab = (['PENDING', 'APPROVED', 'REJECTED'].includes(f.status) ? f.status : 'PENDING') as 'PENDING' | 'APPROVED' | 'REJECTED'
  const [rejectDialogId, setRejectDialogId] = useState<string | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [substituteDialogId, setSubstituteDialogId] = useState<string | null>(null)
  // S2570: who is absent, kept when the window opens: once approved, the request leaves this list and the absent one was offered again
  const [absentId, setAbsentId] = useState<string>()
  const openSubstitute = (id: string) => { setAbsentId(rows.find((r) => r.id === id)?.teacher.id); setSubstituteDialogId(id) }

  const { data: rows = [], isLoading } = useQuery<AbsenceRow[]>({
    queryKey: ['teacher-absences', tab],
    queryFn: () => fetchApi(`/api/teacher-absences?status=${tab}`),
  })

  const respondMutation = useMutation({
    mutationFn: ({ id, decision, rejectionReason }: { id: string; decision: 'APPROVE' | 'REJECT'; rejectionReason?: string }) =>
      fetchApi(`/api/teacher-absences/${id}/respond`, { method: 'POST', body: JSON.stringify({ decision, rejectionReason }) }),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['teacher-absences'] })
      notify.success(vars.decision === 'APPROVE' ? L('Approved', 'اتوافق على الطلب') : L('Rejected', 'الطلب اترفض'))
      setRejectDialogId(null)
      setRejectionReason('')
      if (vars.decision === 'APPROVE') openSubstitute(vars.id)
    },
    onError: (err: unknown) => notify.error(apiErrorMessage(err, L('Failed to respond', 'الرد ماتسجلش'))),
  })

  const shown = rows.filter((r) => {
    const name = `${r.teacher.firstName} ${r.teacher.lastName}`.toLowerCase()
    if (f.q && !name.includes(f.q.trim().toLowerCase())) return false
    if (f.scope && r.scope !== f.scope) return false
    if (f.urgent === '1' && tab === 'PENDING' && !isUrgent(r)) return false
    const d = r.date.slice(0, 10)
    if (f.from && d < f.from) return false
    if (f.to && d > f.to) return false
    return true
  })
  const { data: suggestions = [], isLoading: suggestionsLoading } = useQuery<SuggestionGroup[]>({
    queryKey: ['substitute-suggestions', substituteDialogId],
    queryFn: () => fetchApi(`/api/teacher-absences/${substituteDialogId}/substitute-suggestions`),
    enabled: !!substituteDialogId,
  })

  const assignMutation = useMutation({
    mutationFn: ({ classSectionId, substituteTeacherId }: { classSectionId: string; substituteTeacherId: string }) =>
      saveAskingClash(`/api/teacher-absences/${substituteDialogId}/assign-substitute`, { classSectionId, substituteTeacherId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['substitute-suggestions', substituteDialogId] })
      queryClient.invalidateQueries({ queryKey: ['teacher-absences'] })
      notify.success(L('Substitute requested — awaiting their acceptance', 'اتطلب بديل — مستنيين موافقته'))
    },
    onError: (err: unknown) => notify.error(apiErrorMessage(err, L('Failed to assign substitute', 'طلب البديل ماتمّش'))),
  })

  const noSubstituteMutation = useMutation({
    mutationFn: ({ classSectionId, action }: { classSectionId: string; action: 'CONTINUE' | 'CANCEL_SESSION' }) =>
      fetchApi(`/api/teacher-absences/${substituteDialogId}/no-substitute-action`, {
        method: 'POST',
        body: JSON.stringify({ classSectionId, action }),
      }),
    onSuccess: (_data, vars) => {
      queryClient.invalidateQueries({ queryKey: ['substitute-suggestions', substituteDialogId] })
      queryClient.invalidateQueries({ queryKey: ['teacher-absences'] })
      notify.success(vars.action === 'CANCEL_SESSION' ? L('Session cancelled', 'الحصة اتلغت') : L('Marked as continuing without a substitute', 'اتسجّل إنها هتكمل من غير بديل'))
    },
    onError: (err: unknown) => notify.error(apiErrorMessage(err, L('Failed to save', 'ماتحفظش'))),
  })

  // S2632: the substitute told the office he cannot come
  const dropMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => fetchApi(`/api/substitute-assignments/${id}/respond`, { method: 'POST', body: JSON.stringify({ decision: 'WITHDRAW', reason }) }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['teacher-absences'] }); queryClient.invalidateQueries({ queryKey: ['substitute-suggestions'] }); notify.success(L('Choose another substitute', 'اختار بديل تاني')) },
    onError: (err: unknown) => notify.error(apiErrorMessage(err, L('Failed to save', 'ماتحفظش'))),
  })
  const dropSubstitute = async (id: string) => {
    const reason = await askText(L('The substitute cannot come? The session waits for another one. Write the reason.', 'البديل مش هيقدر ييجي؟ الحصة هترجع محتاجة بديل. اكتب السبب.'), { min: 3, yes: L('He cannot come', 'مش هيقدر ييجي') })
    if (reason) dropMutation.mutate({ id, reason })
  }

  const cancelMutation = useMutation({
    mutationFn: (id: string) => fetchApi(`/api/teacher-absences/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teacher-absences'] })
      notify.success(L('Request cancelled', 'الطلب اتلغى'))
    },
    onError: (err: unknown) => notify.error(apiErrorMessage(err, L('Failed to cancel', 'الإلغاء ماتمّش'))),
  })

  return (
    <PageFrame width="max-w-3xl">
      <PageHeader icon={ICONS.absence} title={L('Absence Requests', 'طلبات غياب المدربين')} help={L('Teacher absence requests awaiting a decision, and their outcomes.', 'طلبات غياب المدربين المستنية قرار، ونتيجتها.')} />
      {/* S2567: an instructor saw the office form (pick any colleague) and it stayed grey for ever: he may only record his own */}
      {role === 'TEACHER'
        ? <div className="flex justify-end"><Link href="/dashboard/teacher/my-schedule" className="inline-flex min-h-10 items-center rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white">{L('I will be absent', 'سجّل غيابي')}</Link></div>
        : can('teacher_absences', 'create') && <div className="flex justify-end"><StaffAbsenceForm /></div>}

      <FilterBar
        search={{ value: f.q, onChange: (q) => setF({ q }), placeholder: L('Search by instructor…', 'ابحث باسم المدرب…') }}
        quick={[
          ...(['PENDING', 'APPROVED', 'REJECTED'] as const).map((t) => ({
            key: t, active: tab === t, onClick: () => setF({ status: t }),
            label: t === 'PENDING' ? L('Pending', 'مستنية') : t === 'APPROVED' ? L('Approved', 'اتوافق عليها') : L('Rejected', 'اترفضت'),
          })),
          ...(tab === 'PENDING' ? [{ key: 'urgent', tone: 'amber' as const, active: f.urgent === '1', onClick: () => setF({ urgent: f.urgent === '1' ? '' : '1' }), label: L('Urgent only', 'العاجل بس'), count: rows.filter(isUrgent).length }] : []),
        ]}
        fields={[
          { key: 'scope', label: L('Type', 'النوع'), value: f.scope, onChange: (scope) => setF({ scope }), options: [{ value: 'FULL_DAY', label: L('Whole day', 'يوم كامل') }, { value: 'SINGLE_SESSION', label: L('One session', 'حصة واحدة') }] },
          { key: 'from', kind: 'date', label: L('From', 'من'), value: f.from, onChange: (from) => setF({ from }) },
          { key: 'to', kind: 'date', label: L('To', 'لـ'), value: f.to, onChange: (to) => setF({ to }) },
        ]}
        active={[f.scope, f.from, f.to, f.urgent].filter(Boolean).length}
        onReset={() => resetF()}
      />

      {isLoading ? (
        <PageSkeleton variant="list" rows={4} title={false} />
      ) : shown.length === 0 ? (
        <p className="text-sm text-slate-400 text-center py-16">{tab === 'PENDING' ? L('No pending requests.', 'مفيش طلبات مستنية.') : tab === 'APPROVED' ? L('No approved requests.', 'مفيش طلبات اتوافق عليها.') : L('No rejected requests.', 'مفيش طلبات اترفضت.')}</p>
      ) : (
        <div className="tn-stagger space-y-3">
          {shown.map((row) => (
            <Card key={row.id} className={isUrgent(row) ? 'border-amber-300 bg-amber-50/40' : ''}>
              <CardContent className="pt-4 space-y-2">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="font-medium text-slate-800 flex items-center gap-1.5">
                      {row.teacher.firstName} {row.teacher.lastName}
                      {row.isForceMajeure && <Badge variant="outline" className="text-rose-600 border-rose-200 text-[10px]">{L('Force majeure', 'ظرف قهري')}</Badge>}
                      {isUrgent(row) && <Badge variant="outline" className="text-amber-700 border-amber-300 text-[10px] gap-1"><AlertTriangle className="w-3 h-3" /> {L('Urgent', 'عاجل')}</Badge>}
                    </p>
                    <p className="text-xs text-slate-500 flex items-center gap-1"><Clock className="w-3 h-3" /> {sessionDay(row.date.slice(0, 10), L('en', 'ar') === 'ar')} · {row.scope === 'FULL_DAY' ? L('Whole day', 'اليوم كله') : row.classSection ? `${row.classSection.className} ${row.classSection.sectionName}` : L('One session', 'حصة واحدة')}</p>
                  </div>
                </div>
                <p className="text-sm text-slate-600">{row.reason}</p>

                {row.status === 'PENDING' && (
                  <div className="flex gap-2 pt-1">
                    <Button size="sm" disabled={respondMutation.isPending} onClick={() => respondMutation.mutate({ id: row.id, decision: 'APPROVE' })}>
                      {L('Approve', 'موافقة')}
                    </Button>
                    <Button size="sm" variant="outline" className="text-red-600 border-red-200" onClick={() => setRejectDialogId(row.id)}>
                      {L('Reject', 'رفض')}
                    </Button>
                    <Button size="sm" variant="ghost" className="text-slate-500" disabled={cancelMutation.isPending} onClick={() => cancelMutation.mutate(row.id)}>
                      {L('Cancel', 'إلغاء')}
                    </Button>
                  </div>
                )}

                {row.status === 'APPROVED' && (
                  <div className="pt-1 space-y-1">
                    {row.substitutes.map((s) => (
                      <p key={s.id} className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                        {L('Substitute:', 'البديل:')} {s.substituteTeacher.firstName} {s.substituteTeacher.lastName} — <Badge variant="outline" className="text-[10px]">{statusName(s.status)}</Badge>
                        {s.status === 'CONFIRMED' && row.date.slice(0, 10) >= cairoToday() && can('teacher_absences', 'update') && <Button size="sm" variant="ghost" className="text-xs text-red-600" disabled={dropMutation.isPending} onClick={() => dropSubstitute(s.id)}>{L('He cannot come', 'مش هيقدر ييجي')}</Button>}
                      </p>
                    ))}
                    {(row.scope === 'FULL_DAY' || !row.substitutes.some((s) => s.status !== 'DECLINED')) && (
                      <div className="flex items-center gap-2">
                        <Button size="sm" variant="outline" onClick={() => openSubstitute(row.id)}>
                          {row.substitutes.some((s) => s.status !== 'DECLINED') ? L('Its sessions', 'حصص اليوم') : L('Find a substitute', 'دوّر على بديل')}
                        </Button>
                        <Button size="sm" variant="ghost" className="text-slate-500" disabled={cancelMutation.isPending} onClick={() => cancelMutation.mutate(row.id)}>
                          {L('Cancel', 'إلغاء')}
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {row.status === 'REJECTED' && (
                  <Badge variant="outline" className="text-rose-600 border-rose-200">{L('Rejected', 'اترفض')}</Badge>
                )}
                {row.status === 'CANCELLED' && (
                  <Badge variant="outline" className="text-slate-500 border-slate-200">{L('Cancelled', 'اتلغى')}</Badge>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Reject dialog */}
      <Dialog open={!!rejectDialogId} onOpenChange={(open) => !open && setRejectDialogId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{L('Reject this request', 'ارفض الطلب ده')}</DialogTitle>
            <DialogDescription>{L('Optional — let the teacher know why.', 'اختياري — قول للمدرب السبب.')}</DialogDescription>
          </DialogHeader>
          <Textarea placeholder={L('Reason (optional)', 'السبب (اختياري)')} value={rejectionReason} onChange={(e) => setRejectionReason(e.target.value)} />
          <DialogFooter>
            <Button
              variant="destructive"
              disabled={respondMutation.isPending}
              onClick={() => rejectDialogId && respondMutation.mutate({ id: rejectDialogId, decision: 'REJECT', rejectionReason })}
            >
              {respondMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : L('Reject', 'ارفض')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Substitute suggestions dialog */}
      <Dialog open={!!substituteDialogId} onOpenChange={(open) => !open && setSubstituteDialogId(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto max-w-lg">
          <DialogHeader>
            <DialogTitle>{L('Find a substitute', 'دوّر على بديل')}</DialogTitle>
            <DialogDescription>{L('Qualified and free at that time. You can still pick anyone else if needed.', 'مؤهلين وفاضيين في الوقت ده. وتقدر تختار أي حد تاني لو محتاج.')}</DialogDescription>
          </DialogHeader>
          {suggestionsLoading ? (
            <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
          ) : suggestions.length === 0 ? (
            <p className="text-sm text-slate-400">{L('No affected sessions found.', 'مفيش حصص متأثرة.')}</p>
          ) : (
            <div className="space-y-3">
              {suggestions.map((sg) => (
                <div key={sg.classSectionId} className="border border-slate-100 rounded-xl p-3">
                  <p className="text-sm font-medium text-slate-800">{sg.groupLabel} · {sg.time}</p>
                  <p className="text-xs text-slate-400 mb-2">{sg.courseName} — {sg.levelName}</p>
                  {sg.existingAssignment ? (
                    <Badge variant="outline">{L('Substitute', 'البديل')} {sg.existingAssignment.status === 'CONFIRMED' ? L('confirmed', 'وافق') : L('waiting', 'لسه ماوافقش')}</Badge>
                  ) : sg.candidates.length === 0 ? (
                    <div className="space-y-2">
                      <p className="text-xs text-rose-600">{L('No qualified instructor is free. Ask anyone you trust with it, or:', 'مفيش مدرب مؤهل وفاضي. اطلب من أي حد تثق إنه يقدر عليها، أو:')}</p>
                      <PickInstructor disabled={assignMutation.isPending} absentId={absentId} onPick={(id) => assignMutation.mutate({ classSectionId: sg.classSectionId, substituteTeacherId: id })} />
                      <div className="flex gap-2">
                        <Button
                          size="sm" variant="outline"
                          disabled={noSubstituteMutation.isPending}
                          onClick={() => noSubstituteMutation.mutate({ classSectionId: sg.classSectionId, action: 'CONTINUE' })}
                        >
                          {L('Continue anyway', 'كمّل برضه')}
                        </Button>
                        <Button
                          size="sm" variant="outline" className="text-red-600 border-red-200"
                          disabled={noSubstituteMutation.isPending}
                          onClick={() => noSubstituteMutation.mutate({ classSectionId: sg.classSectionId, action: 'CANCEL_SESSION' })}
                        >
                          {L('Cancel session', 'إلغاء الحصة')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {sg.candidates.map((c) => (
                        <Button
                          key={c.id} size="sm" variant="outline"
                          disabled={assignMutation.isPending}
                          onClick={() => assignMutation.mutate({ classSectionId: sg.classSectionId, substituteTeacherId: c.id })}
                        >
                          {c.name}
                        </Button>
                      ))}
                      <details className="w-full text-xs"><summary className="flex min-h-10 cursor-pointer items-center text-indigo-600">{L('Somebody else', 'حد تاني')}</summary>
                        <PickInstructor disabled={assignMutation.isPending} absentId={absentId} onPick={(id) => assignMutation.mutate({ classSectionId: sg.classSectionId, substituteTeacherId: id })} />
                      </details>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </PageFrame>
  )
}
