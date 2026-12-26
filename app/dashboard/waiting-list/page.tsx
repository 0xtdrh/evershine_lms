'use client'

import { saveAskingClash } from '@/lib/clash-client'
import { ICONS } from '@/lib/ui/icons'
import { FilterBar } from '@/components/ui/filter-bar'
import { useUrlFilters } from '@/hooks/use-url-filters'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi, ApiError } from '@/lib/api-client'
import { FullGroupDialog } from '@/components/groups/FullGroupDialog'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Loader2, UsersRound } from 'lucide-react'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { L, useI18n } from '@/lib/i18n/client'
import { campusLabel } from '@/lib/places/label'
import { WaitingEntrySheet, type SheetEntry } from '@/components/waiting/WaitingEntrySheet'
import { useWantedTimes } from '@/components/register/WantedTimes'
import { useUrlTab } from '@/hooks/use-url-tab'
import { ChildrenList, courseLevel, type Ref, type WaitingData, type Wish, type WStudent } from '@/components/waiting/ChildrenList'
import { Queues } from '@/components/waiting/Queues'
import { Results } from '@/components/waiting/Results'
import { WaitingSettingsCard } from '@/components/waiting/WaitingSettingsCard'

interface Course { id: string; name: string }
interface Level { id: string; subjectId: string; name: string; order: number }
interface GroupOption { id: string; label: string; campus: Ref; course: Ref | null; level: Ref | null; displayStatus: 'ACTIVE' | 'UPCOMING' | 'COMPLETED'; studentCount: number; maxStudents?: number | null }

export default function WaitingListPage() {
  useI18n() // re-render on a language switch
  const { can } = useMyPermissions()
  const canAddToGroup = can('class_sections', 'update') // POST /api/groups/[id]/students
  const canWish = can('waiting_list', 'create')
  const canCancelWish = can('waiting_list', 'update')
  const wanted = useWantedTimes() // S425: days + time families asked for
  const queryClient = useQueryClient()
  const canSettings = can('platform_settings', 'update')
  const [tab, setTab] = useUrlTab()
  const canResults = can('business_growth', 'read')
  const view = tab === 'children' || (tab === 'results' && canResults) || (tab === 'settings' && canSettings) ? tab : 'queues'
  const [queue, setQueue] = useState<string | null>(null)
  // a link to one queue (the customer's file)
  useEffect(() => { const q = new URLSearchParams(location.search).get('queue'); if (q) setQueue(q) }, [])

  // S110: filters in the link — search, branch, course, waiting a long time
  const [wf, setWf, resetWf] = useUrlFilters({ q: '', campus: '', course: '', long: '' })
  const campusFilter = wf.campus || 'ALL', courseFilter = wf.course || 'ALL'

  const { data: campuses = [] } = useQuery<Ref[]>({ queryKey: ['campuses'], queryFn: () => fetchApi('/api/campuses') })
  const { data: courses = [] } = useQuery<Course[]>({ queryKey: ['academic-subjects-for-config'], queryFn: () => fetchApi('/api/academic-subjects') })

  const params = new URLSearchParams()
  if (campusFilter !== 'ALL') params.set('campusId', campusFilter)
  if (courseFilter !== 'ALL') params.set('subjectId', courseFilter)
  const { data: rawData, isLoading, isError, error } = useQuery<WaitingData>({
    queryKey: ['waiting-list', campusFilter, courseFilter],
    queryFn: () => fetchApi(`/api/waiting-list?${params.toString()}`),
    enabled: view === 'children',
  })
  // search + «waiting 30+ days» are applied here, on every tab
  const data = useMemo(() => {
    if (!rawData) return rawData
    const q = wf.q.trim().toLowerCase()
    const ok = (st: WStudent & { daysWaiting?: number | null }) =>
      (!q || st.name.toLowerCase().includes(q) || st.registrationNumber.toLowerCase().includes(q) || (st.phone ?? '').includes(q)) &&
      (wf.long !== '1' || (st.daysWaiting ?? 0) >= 30)
    return {
      ...rawData,
      upcomingGroups: rawData.upcomingGroups.map((g) => ({ ...g, students: g.students.filter(ok) })).filter((g) => g.students.length > 0),
      notInGroup: rawData.notInGroup.filter(ok),
      finished: rawData.finished.filter(ok),
      wishes: rawData.wishes.filter((w) => ok({ ...w.student, daysWaiting: w.daysWaiting })),
    }
  }, [rawData, wf.q, wf.long])
  // S868 (12/12): the count covers every tab the filter applies to (it left out «group not started yet» and wishes)
  const longCount = rawData ? [...rawData.upcomingGroups.flatMap((g) => g.students), ...rawData.notInGroup, ...rawData.finished, ...rawData.wishes].filter((x) => ((x as { daysWaiting?: number | null }).daysWaiting ?? 0) >= 30).length : 0

  const { data: groups = [] } = useQuery<GroupOption[]>({ queryKey: ['groups'], queryFn: () => fetchApi('/api/groups') })
  const refresh = () => {
    for (const k of ['waiting-list', 'waiting-queues', 'groups']) queryClient.invalidateQueries({ queryKey: [k] })
  }

  // ── Add to group ──────────────────────────────────────────────────────
  const [addTo, setAddTo] = useState<{ student: WStudent; preferLevelId?: string | null; preferCourseId?: string | null } | null>(null)
  const [groupId, setGroupId] = useState('')
  const groupChoices = useMemo(() => {
    if (!addTo) return []
    const open = groups.filter((g) => g.displayStatus !== 'COMPLETED' && g.campus.id === addTo.student.campus.id)
    const score = (g: GroupOption) =>
      (addTo.preferLevelId && g.level?.id === addTo.preferLevelId ? 2 : 0) +
      (addTo.preferCourseId && g.course?.id === addTo.preferCourseId ? 1 : 0)
    return [...open].sort((a, b) => score(b) - score(a) || a.label.localeCompare(b.label))
  }, [groups, addTo])
  const addToGroup = useMutation({
    mutationFn: () => saveAskingClash(`/api/groups/${groupId}/students`, { studentId: addTo!.student.id }),
    onSuccess: () => {
      notify.success(L('Student added to the group', 'الطالب اتضاف للجروب'))
      setAddTo(null)
      setGroupId('')
      refresh()
    },
    onError: (err: Error) => {
      if (err instanceof ApiError && err.code === 'GROUP_FULL') {
        setFullTarget({ groupId, studentId: addTo!.student.id, message: err.message })
        return
      }
      notify.error(err.message || L('Could not add the student', 'الطالب ماتضافش'))
    },
  })
  const [fullTarget, setFullTarget] = useState<{ groupId: string; studentId: string; message: string } | null>(null)

  // ── Add wish ──────────────────────────────────────────────────────────
  const [wishFor, setWishFor] = useState<WStudent | null>(null)
  const [wishForm, setWishForm] = useState({ subjectId: '', levelId: 'NONE', notes: '' })
  const { data: wishLevels = [] } = useQuery<Level[]>({
    queryKey: ['levels', wishForm.subjectId],
    queryFn: () => fetchApi(`/api/levels?subjectId=${wishForm.subjectId}`),
    enabled: !!wishForm.subjectId,
  })
  const openWish = (s: WStudent, subjectId = '', levelId: string | null = null) => {
    setWishFor(s)
    setWishForm({ subjectId, levelId: levelId ?? 'NONE', notes: '' })
  }
  const addWish = useMutation({
    mutationFn: () =>
      fetchApi('/api/waiting-list/entries', {
        method: 'POST',
        body: JSON.stringify({
          studentId: wishFor!.id,
          subjectId: wishForm.subjectId,
          levelId: wishForm.levelId === 'NONE' ? null : wishForm.levelId,
          notes: wishForm.notes || undefined,
        }),
      }),
    onSuccess: () => {
      notify.success(L('Added to the waiting list', 'اتضاف لقايمة الانتظار'))
      setWishFor(null)
      refresh()
    },
    onError: (err: Error) => notify.error(err.message || L('Could not add to the waiting list', 'ماتضافش لقايمة الانتظار')),
  })
  // one child: the seat kept for him, what happened, out of the list with a reason
  const [sheet, setSheet] = useState<SheetEntry | null>(null)
  const openSheet = (w: Wish & { student: WStudent }, leaving = false) =>
    setSheet({ id: w.id, name: w.student.name, line: `${courseLevel(w.course, w.level)} · ${w.student.campus.name}`, group: w.group?.label ?? null, offerUntil: w.offerUntil, leaving })

  return (
    <PageFrame>
      <PageHeader
        icon={ICONS.waiting}
        title={L('Waiting List', 'قايمة الانتظار')}
        help={L('Students waiting for a group, per course and level.', 'الطلاب المستنيين جروب، لكل كورس ومستوى.')}
        more={[{ label: L('Groups', 'الجروبات'), href: '/dashboard/groups', icon: UsersRound }]}
      />
      {/* one open queue = its own page: the numbers of the whole list stay out of the way */}
      {!(view === 'queues' && queue) && <><ScreenNumbers screen="waiting" campusId={wf.campus || undefined} /><AttentionLine screen="waiting" /></>}
      <Tabs value={view} onValueChange={(v) => { setTab(v); setQueue(null) }}>
        <TabsList>
          <TabsTrigger value="queues">{L('Queues', 'الطوابير')}</TabsTrigger>
          <TabsTrigger value="children">{L('Children', 'الأطفال')}</TabsTrigger>
          {canResults && <TabsTrigger value="results">{L('Results', 'النتايج')}</TabsTrigger>}
          {canSettings && <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>}
        </TabsList>
      </Tabs>

      {view === 'results' && <Results campusId={wf.campus} />}
      {view === 'settings' && <WaitingSettingsCard courses={courses} />}
      {view === 'queues' && (
        <Queues selected={queue} onSelect={setQueue} campuses={campuses} campusId={wf.campus} onCampus={(campus) => setWf({ campus })} canOpenGroup={can('class_sections', 'create')} canAsk={canCancelWish}
          onChild={(c, q) => setSheet({ id: c.entryId, name: c.name, line: `${courseLevel(q.course, q.level)} · ${q.campus.name}`, group: c.group?.label ?? null, offerUntil: c.offerUntil })}
          onAdd={canAddToGroup ? (c, q) => {
            setAddTo({ student: { id: c.studentId, name: c.name, registrationNumber: c.registrationNumber, age: c.age, phone: c.phone, campus: q.campus, registeredAt: '' }, preferCourseId: q.course.id, preferLevelId: q.level?.id })
            setGroupId('')
          } : undefined} />
      )}

      {view === 'children' && <>
      <div className="print:hidden"><DataExchangeButtons dataset="waitingList" /></div>
      <FilterBar
        search={{ value: wf.q, onChange: (q) => setWf({ q }), placeholder: L('Search name, reg. no. or phone…', 'ابحث بالاسم أو رقم التسجيل أو الموبايل…') }}
        quick={[{ key: 'long', tone: 'amber', active: wf.long === '1', onClick: () => setWf({ long: wf.long === '1' ? '' : '1' }), label: L('Waiting 30+ days', 'مستني أكتر من 30 يوم'), count: longCount }]}
        fields={[
          ...(campuses.length > 1 ? [{ key: 'campus', label: L('Branch', 'الفرع'), value: wf.campus, onChange: (campus: string) => setWf({ campus }), options: campuses.map((c) => ({ value: c.id, label: campusLabel(c) })) }] : []),
          { key: 'course', label: L('Course', 'الكورس'), value: wf.course, onChange: (course) => setWf({ course }), options: courses.map((c) => ({ value: c.id, label: c.name })) },
        ]}
        active={[wf.campus, wf.course, wf.long].filter(Boolean).length}
        onReset={() => resetWf()}
      />

      {isLoading ? (
        <PageSkeleton variant="list" rows={6} title={false} />
      ) : isError || !data ? (
        <p className="text-sm text-red-600">{(error as Error)?.message ?? L('Could not load the waiting list', 'قايمة الانتظار ماحمّلتش')}</p>
      ) : (
        <ChildrenList data={data} wantedCount={wanted.data?.list.length ?? 0} canClose={canCancelWish}
          onSheet={(w) => openSheet(w)}
          onNote={canCancelWish ? async (id, notes) => { await fetchApi(`/api/waiting-list/entries/${id}`, { method: 'PATCH', body: JSON.stringify({ notes }) }); refresh() } : undefined}
          onAdd={canAddToGroup ? (student, courseId, levelId) => { setAddTo({ student, preferCourseId: courseId, preferLevelId: levelId }); setGroupId('') } : undefined}
          onWait={canWish ? openWish : undefined} />
      )}
      </>}

      {/* ── Add to group dialog ─────────────────────────────────────── */}
      <Dialog open={!!addTo} onOpenChange={(o) => !o && setAddTo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{L('Add', 'ضيف')} {addTo?.student.name} {L('to a group', 'لجروب')}</DialogTitle>
            <DialogDescription>{L('Groups in', 'جروبات في')} {addTo?.student.campus.name} {L('that are running or not started yet. Matching course/level first.', 'شغالة أو لسه مابدأتش. نفس الكورس / المستوى الأول.')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>{L('Group', 'الجروب')}</Label>
            <Select value={groupId} onValueChange={setGroupId}>
              <SelectTrigger><SelectValue placeholder={groupChoices.length ? L('Choose a group', 'اختار جروب') : L('No open groups in this branch', 'مفيش جروبات مفتوحة في الفرع ده')} /></SelectTrigger>
              <SelectContent>
                {groupChoices.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.label} — {courseLevel(g.course, g.level)} ({g.displayStatus === 'UPCOMING' ? L('not started', 'لسه مابدأش') : L('running', 'شغال')}, {g.studentCount}{g.maxStudents ? `/${g.maxStudents}` : ''}{g.maxStudents && g.studentCount >= g.maxStudents ? L(' · full', ' · كامل') : ''})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddTo(null)}>{L('Cancel', 'إلغاء')}</Button>
            <Button disabled={!groupId || addToGroup.isPending} onClick={() => addToGroup.mutate()}>
              {addToGroup.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />} {L('Add', 'ضيف')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Add wish dialog ─────────────────────────────────────────── */}
      <Dialog open={!!wishFor} onOpenChange={(o) => !o && setWishFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{L('Waiting list:', 'قايمة الانتظار:')} {wishFor?.name}</DialogTitle>
            <DialogDescription>{L('Which course (and level, if known) is this student waiting for?', 'الطالب ده مستني أنهي كورس (والمستوى لو معروف)؟')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>{L('Course', 'الكورس')}</Label>
              <Select value={wishForm.subjectId} onValueChange={(v) => setWishForm({ ...wishForm, subjectId: v, levelId: 'NONE' })}>
                <SelectTrigger><SelectValue placeholder={L('Choose a course', 'اختار كورس')} /></SelectTrigger>
                <SelectContent>{courses.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{L('Level', 'المستوى')}</Label>
              <Select value={wishForm.levelId} onValueChange={(v) => setWishForm({ ...wishForm, levelId: v })} disabled={!wishForm.subjectId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="NONE">{L('Not decided yet', 'لسه ماتحددش')}</SelectItem>
                  {wishLevels.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{L('Notes (optional)', 'ملاحظات (اختياري)')}</Label>
              <Textarea value={wishForm.notes} onChange={(e) => setWishForm({ ...wishForm, notes: e.target.value })} placeholder={L('e.g. prefers evenings, placement test on Sunday', 'مثلاً: يفضّل بالليل، اختبار تحديد مستوى يوم الأحد')} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWishFor(null)}>{L('Cancel', 'إلغاء')}</Button>
            <Button disabled={!wishForm.subjectId || addWish.isPending} onClick={() => addWish.mutate()}>
              {addWish.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />} {L('Save', 'حفظ')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <WaitingEntrySheet entry={sheet} canEdit={canCancelWish} onClose={() => setSheet(null)} onDone={refresh} />
      <FullGroupDialog target={fullTarget} onClose={() => setFullTarget(null)} onDone={() => { setAddTo(null); setGroupId(''); refresh() }} />
    </PageFrame>
  )
}
