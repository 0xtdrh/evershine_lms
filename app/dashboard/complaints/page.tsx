'use client'

/**
 * Phase D complaints & suggestions (docs/design-phase-d.md) → S142 «Support» (owner 2/12): request types (technical, money,
 * admin, complaint, suggestion, thanks), help answers shown while writing, quick replies, per-type settings.
 * Students / parents: send a complaint, suggestion or thank-you and follow it.
 * Staff with complaints permissions: the queue, phone complaints, the monthly report, settings.
 */

import { ListEmpty } from '@/components/ui/list-empty'
import { InlineSelect } from '@/components/ui/inline-edit'
import { ICONS } from '@/lib/ui/icons'
import { ScreenSkeleton } from '@/components/ui/screen-skeleton'
import { FilterBar } from '@/components/ui/filter-bar'
import { useUrlFilters } from '@/hooks/use-url-filters'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { AccessDenied } from '@/components/AccessDenied'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ComplaintThread, KIND_ICON, KIND_LABEL, STATUS_LABEL, TOPIC_LABEL } from '@/components/complaints/ComplaintThread'
import { AnswerSuggestions } from '@/components/support/AnswerSuggestions'
import { SupportSettingsCard } from '@/components/support/SupportSettingsCard'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { AlertOctagon, BookOpen, Loader2, MessageSquarePlus, Phone } from 'lucide-react'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { L, useI18n } from '@/lib/i18n/client'
import { MonthInput } from '@/components/ui/month-input'

interface Row {
  id: string; number: string | null; kind: string; topic: string | null; status: string; source: string; text: string; sender: string
  student: string | null; group: string | null; assignedTo: string | null; overdue: boolean; escalated: boolean; satisfied: boolean | null; replies: number; createdAt: string
}
interface ListData { portal: boolean; complaints: Row[]; kinds?: string[] }
interface Child { id: string; firstName: string; lastName: string }

const STATUS_CLS: Record<string, string> = {
  NEW: 'bg-amber-50 text-amber-700 border-amber-200',
  IN_PROGRESS: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  RESOLVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CLOSED: 'bg-slate-50 text-slate-500 border-slate-200',
}
const KINDS = ['TECH', 'MONEY', 'ADMIN', 'COMPLAINT', 'SUGGESTION', 'PRAISE'] as const
const TOPICS = ['INSTRUCTOR', 'SCHEDULE', 'PAYMENT', 'PLACE', 'SESSION', 'EVENT', 'OTHER'] as const

function RowList({ rows, onOpen, staff, onStatus }: { rows: Row[]; onOpen: (id: string) => void; staff: boolean; onStatus?: (id: string, status: string) => Promise<unknown> }) {
  // S328: an empty queue is good news; a family sees how to write to us
  if (!rows.length) return staff
    ? <ListEmpty good compact icon={ICONS.complaint} title={L('Nothing waiting here 👌', 'مفيش حاجة مستنية هنا 👌')} hint={L('Open the «All» chip to see older ones; a phone complaint is recorded from «Record by phone».', 'افتح «الكل» تشوف القديم، والشكوى اللي بالتليفون بتتسجل من «تسجيل من التليفون».')} />
    : <ListEmpty compact icon={ICONS.complaint} title={L('No messages yet', 'لسه مفيش رسايل')} hint={L('A question, a problem or an idea? Write to us from «New message» — we answer here.', 'عندك سؤال أو مشكلة أو فكرة؟ ابعتلنا من «رسالة جديدة» وهنرد هنا.')} />
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.id} role="button" tabIndex={0} data-row={r.id} onClick={() => onOpen(r.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(r.id) } }} className={`w-full cursor-pointer rounded-lg border p-3 text-start text-sm transition hover:bg-slate-50 ${r.overdue ? 'border-rose-300' : 'border-slate-200'}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-slate-500">{r.number} · {KIND_LABEL[r.kind] ?? r.kind}{r.topic ? ` · ${TOPIC_LABEL[r.topic] ?? r.topic}` : ''} · {new Date(r.createdAt).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'))}</span>
            <span className="flex items-center gap-1.5">
              {staff && r.overdue && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">{L('LATE', 'متأخرة')}</span>}
              {staff && r.escalated && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">{L('escalated', 'متصعّدة')}</span>}
              {/* S355: staff who handle complaints change the stage from the list */}
              {onStatus
                ? <InlineSelect label={L('Stage', 'المرحلة')} value={r.status} className={STATUS_CLS[r.status] ?? ''} onSave={(v) => onStatus(r.id, v)}
                    options={['NEW', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map((x) => ({ value: x, label: STATUS_LABEL[x] ?? x }))} />
                : <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS_CLS[r.status] ?? ''}`}>{STATUS_LABEL[r.status] ?? r.status}</span>}
            </span>
          </div>
          {staff && <p className="mt-0.5 font-medium text-slate-800">{r.sender}{r.student ? ` · ${r.student}` : ''}{r.group ? ` · ${r.group}` : ''}</p>}
          <p className="line-clamp-2 text-slate-700">{r.text}</p>
          <p className="mt-0.5 text-[11px] text-slate-400">{r.replies} {L(r.replies === 1 ? 'reply' : 'replies', 'رد')}{staff ? ` · ${r.assignedTo ? `${L('responsible', 'المسؤول')}: ${r.assignedTo}` : L('nobody responsible yet', 'لسه مفيش مسؤول')}` : ''}</p>
        </div>
      ))}
    </div>
  )
}

function NewMessageForm({ portal, onDone, kinds, initialKind }: { portal: boolean; onDone: () => void; kinds?: string[]; initialKind?: string | null }) {
  const allowed = KINDS.filter((k) => !kinds || kinds.includes(k))
  const [kind, setKind] = useState<(typeof KINDS)[number]>((allowed.find((k) => k === initialKind) ?? (portal ? allowed[0] : 'COMPLAINT')) ?? 'COMPLAINT')
  const [topic, setTopic] = useState<(typeof TOPICS)[number]>('OTHER')
  const [body, setBody] = useState('')
  const [studentId, setStudentId] = useState('')
  const [from, setFrom] = useState<'PARENT' | 'STUDENT'>('PARENT')
  const [search, setSearch] = useState('')
  const { data: children } = useQuery({ queryKey: ['guardian-children'], queryFn: () => fetchApi<Child[]>('/api/guardian-portal/children'), enabled: portal })
  const { data: found } = useQuery({
    queryKey: ['complaint-student-search', search],
    queryFn: () => fetchApi<Child[] | { items?: Child[] }>(`/api/students?search=${encodeURIComponent(search)}&limit=8`),
    enabled: !portal && search.trim().length >= 2,
  })
  const foundList: (Child & { registrationNumber?: string })[] = Array.isArray(found) ? found : (found as { items?: Child[] })?.items ?? []
  const send = useMutation({
    mutationFn: () => fetchApi('/api/complaints', { method: 'POST', body: JSON.stringify(portal ? { kind, topic: kind === 'COMPLAINT' ? topic : 'OTHER', body, studentId: studentId || null } : { kind, topic: kind === 'COMPLAINT' ? topic : 'OTHER', body, studentId, from }) }),
    onSuccess: () => { notify.success(portal ? L('Sent — we will reply soon', 'اتبعتت — هنرد عليك قريب') : L('Recorded', 'اتسجلت')); setBody(''); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  const kids = children ?? []
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2">
        {allowed.map((k) => (
          <button key={k} type="button" onClick={() => setKind(k)} className={`min-h-10 rounded-full border px-3 text-xs font-semibold ${kind === k ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>
            {KIND_ICON[k]} {KIND_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {kind === 'COMPLAINT' && (
          <Select value={topic} onValueChange={(v) => setTopic(v as (typeof TOPICS)[number])}>
            <SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger>
            <SelectContent>{TOPICS.map((t) => <SelectItem key={t} value={t}>{TOPIC_LABEL[t]}</SelectItem>)}</SelectContent>
          </Select>
        )}
        {portal && kids.length > 1 && (
          <Select value={studentId} onValueChange={setStudentId}>
            <SelectTrigger className="h-9 w-48"><SelectValue placeholder={L('About which child?', 'بخصوص أنهي ابن؟')} /></SelectTrigger>
            <SelectContent>{kids.map((c) => <SelectItem key={c.id} value={c.id}>{c.firstName} {c.lastName}</SelectItem>)}</SelectContent>
          </Select>
        )}
        {!portal && (
          <Select value={from} onValueChange={(v) => setFrom(v as 'PARENT' | 'STUDENT')}>
            <SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="PARENT">{L('From the parent', 'من ولي الأمر')}</SelectItem><SelectItem value="STUDENT">{L('From the student', 'من الطالب')}</SelectItem></SelectContent>
          </Select>
        )}
      </div>
      {!portal && (
        <div className="space-y-1">
          <Input className="h-9" placeholder={L('Search the student (name or registration no.)', 'دوّر على الطالب (الاسم أو رقم التسجيل)')} value={search} onChange={(e) => setSearch(e.target.value)} />
          <div className="flex flex-wrap gap-1.5">
            {foundList.map((s) => (
              <button key={s.id} type="button" onClick={() => setStudentId(s.id)} className={`rounded-full border px-2.5 py-1 text-xs ${studentId === s.id ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200'}`}>
                {s.firstName} {s.lastName}{s.registrationNumber ? ` · ${s.registrationNumber}` : ''}
              </button>
            ))}
          </div>
        </div>
      )}
      <textarea className="min-h-[100px] w-full rounded-md border border-slate-200 bg-white p-2" maxLength={5000} placeholder={L('Write the details…', 'اكتب التفاصيل…')} value={body} onChange={(e) => setBody(e.target.value)} />
      {portal && !['PRAISE', 'SUGGESTION'].includes(kind) && <AnswerSuggestions text={body} onAnswered={() => { setBody(''); onDone() }} />}
      <p className="text-xs text-slate-500">{portal ? L('Your name is shown with the message. We reply here and you get a notification.', 'اسمك بيظهر مع الرسالة. هنرد هنا وهيوصلك إشعار.') : L('Saved in the parent’s name as "recorded by phone", with an internal note that you recorded it.', 'بتتحفظ باسم ولي الأمر "اتسجلت بالتليفون"، مع ملاحظة داخلية إنك اللي سجلتها.')}</p>
      <Button className="gap-1.5" disabled={body.trim().length < 3 || (!portal && !studentId) || send.isPending} onClick={() => send.mutate()}>
        {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : portal ? <MessageSquarePlus className="h-4 w-4" /> : <Phone className="h-4 w-4" />} {portal ? L('Send', 'ابعت') : L('Record', 'سجّل')}
      </Button>
    </div>
  )
}

function ReportTab({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7))
  const { data } = useQuery({
    queryKey: ['complaints-report', month],
    queryFn: () => fetchApi<{ report: { total: number; byKind: Record<string, number>; byTopic: Record<string, number>; byBranch: Record<string, number>; byStatus: Record<string, number>; escalated: number; avgHoursToResolve: number | null; solvedRate: number | null; avgHandlingRating: number | null; avgFirstReplyHours: number | null; solvedFirstTimePct: number | null; reopened: number }; settings: { replyHours: number; autoCloseDays: number } }>(`/api/complaints/report?month=${month}`),
  })
  const [s, setS] = useState({ replyHours: 24, autoCloseDays: 3 })
  useEffect(() => { if (data) setS(data.settings) }, [data])
  const save = useMutation({
    mutationFn: () => fetchApi('/api/complaints/report', { method: 'PUT', body: JSON.stringify(s) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['complaints-report'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const r = data?.report
  const block = (title: string, m?: Record<string, number>, labels?: Record<string, string>) => (
    <Card><CardHeader className="pb-1"><CardTitle className="text-sm">{title}</CardTitle></CardHeader><CardContent className="space-y-1 text-sm">
      {m && Object.keys(m).length ? Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => <div key={k} className="flex justify-between"><span>{labels?.[k] ?? k}</span><span className="font-semibold">{v}</span></div>) : <p className="text-slate-400">—</p>}
    </CardContent></Card>
  )
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2"><MonthInput className="h-9 w-44" value={month} onChange={setMonth} /></div>
      {!r ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[[L('Requests', 'الطلبات'), r.total], [L('Escalated', 'اتصعّدت'), r.escalated], [L('Avg. hours to the first reply', 'متوسط ساعات أول رد'), r.avgFirstReplyHours ?? '—'], [L('Avg. hours to solve', 'متوسط ساعات الحل'), r.avgHoursToResolve ?? '—'], [L('Said "solved"', 'قالوا "اتحلّت"'), r.solvedRate == null ? '—' : `${r.solvedRate}%`], [L('Solved from the first time', 'اتحلّت من أول مرة'), r.solvedFirstTimePct == null ? '—' : `${r.solvedFirstTimePct}%`], [L('Came back «not solved»', 'رجعت «ماتحلّتش»'), r.reopened]].map(([l, v]) => (
              <Card key={l as string}><CardContent className="pt-4"><p className="text-xs text-slate-500">{l}</p><p className="text-2xl font-bold">{v}</p></CardContent></Card>
            ))}
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            {block(L('By type', 'حسب النوع'), r.byKind, KIND_LABEL)}
            {block(L('Complaints by topic', 'الشكاوى حسب الموضوع'), r.byTopic, TOPIC_LABEL)}
            {block(L('By branch', 'حسب الفرع'), r.byBranch)}
            {block(L('By stage', 'حسب المرحلة'), r.byStatus, STATUS_LABEL)}
          </div>
        </>
      )}
      <SupportSettingsCard canEdit={canEdit} />
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{L('Closing solved requests', 'قفل الطلبات اللي اتحلّت')}</CardTitle><CardDescription>{L('Solved ones close by themselves if the sender does not answer «was it solved?».', 'اللي اتحلّت بتتقفل لوحدها لو صاحبها مردّش على «اتحلّت؟».')}</CardDescription></CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-1.5">{L('Close solved ones after', 'اقفل اللي اتحلّت بعد')} <Input type="number" min={1} max={60} className="h-8 w-20" value={s.autoCloseDays} disabled={!canEdit} onChange={(e) => setS({ ...s, autoCloseDays: Number(e.target.value) || 3 })} /> {L('days', 'يوم')}</label>
          {canEdit && <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>{L('Save', 'حفظ')}</Button>}
        </CardContent>
      </Card>
    </div>
  )
}

export default function ComplaintsPage() {
  const [urlTab, setUrlTab] = useUrlTab()
  const { data: session } = useSession()
  useI18n() // re-render on a language switch
  const role = session?.user?.role ?? ''
  const { can, ready: permsReady } = useMyPermissions() // effective permissions (Permissions page + overrides)
  const portal = ['STUDENT', 'PARENT', 'GUARDIAN'].includes(role)
  const staffRead = can('complaints', 'read')
  const [open, setOpen] = useState<string | null>(null)
  // S110: filters in the link — status, type, mine / overdue, search
  const [cf, setCf, resetCf] = useUrlFilters({ q: '', status: 'OPEN', kind: '', extra: '' })
  const status = cf.status || 'OPEN', kind = cf.kind || 'all'
  const extra = (cf.extra === 'mine' || cf.extra === 'overdue' ? cf.extra : 'all') as 'all' | 'mine' | 'overdue'
  const sp = useSearchParams()
  const newKind = sp.get('new')
  const [showForm, setShowForm] = useState(!!newKind)
  const qc = useQueryClient()
  const qs = portal ? '' : `?status=${status}${kind !== 'all' ? `&kind=${kind}` : ''}${extra === 'mine' ? '&mine=1' : extra === 'overdue' ? '&overdue=1' : ''}`
  const { data, isLoading } = useQuery({ queryKey: ['complaints', qs], queryFn: () => fetchApi<ListData>(`/api/complaints${qs}`), enabled: portal || staffRead })
  if (!role) return <ScreenSkeleton />
  if (!portal && !staffRead) return <AccessDenied title={L('Complaints', 'الشكاوى')} message={L("You don't have access to complaints.", 'مالكش صلاحية على الشكاوى.')} />
  const allRows = data?.complaints ?? []
  const cq = cf.q.trim().toLowerCase()
  const rows = portal || !cq ? allRows : allRows.filter((r) => [r.number, r.text, r.sender, r.student, r.group, r.assignedTo].some((x) => x?.toLowerCase().includes(cq)))
  const refresh = () => qc.invalidateQueries({ queryKey: ['complaints'] })

  return (
    <PageFrame width="max-w-6xl" phoneBar={portal || can('complaints', 'create')}>
      <PageHeader
        icon={ICONS.complaint}
        title={L('Support & complaints', 'الدعم والشكاوى')}
        help={portal ? L('Need help, have a problem, an idea, or a thank-you? Send it here and follow our reply.', 'محتاج مساعدة، أو عندك مشكلة أو فكرة أو شكر؟ ابعتها هنا وتابع ردنا.') : L('Every request goes to the secretaries and its responsible person, with a reply deadline; late ones go up.', 'كل طلب بيروح للسكرتارية والمسؤول عنه بميعاد رد، والمتأخر بيتصعّد.')}
        primary={portal
          ? { label: L('New request', 'طلب جديد'), onClick: () => setShowForm(!showForm), icon: MessageSquarePlus }
          : { label: L('Record by phone', 'تسجيل من التليفون'), onClick: () => setUrlTab('phone'), icon: Phone, hidden: !can('complaints', 'create') }}
        more={[{ label: L('Help & FAQ', 'مساعدة وأسئلة شائعة'), href: '/dashboard/help', icon: BookOpen }]}
      />
      {!portal && <>
        <ScreenNumbers
          screen="complaints"
          pick={(n) => n.key === 'C_OPEN' ? { active: status === 'OPEN' && extra === 'all', onClick: () => { setUrlTab('queue'); setCf({ status: 'OPEN', extra: '' }) } }
            : n.key === 'C_MINE' ? { active: extra === 'mine', onClick: () => { setUrlTab('queue'); setCf({ status: 'OPEN', extra: extra === 'mine' ? '' : 'mine' }) } }
            : undefined}
        />
        <AttentionLine screen="complaints" />
      </>}

      {portal ? (
        <>
          {showForm && data && <Card><CardContent className="pt-5">{data.kinds && !data.kinds.length ? <p className="text-sm text-slate-500">{L('Requests are sent from the parent account.', 'الطلبات بتتبعت من حساب ولي الأمر.')}</p> : <NewMessageForm portal kinds={data.kinds} initialKind={newKind} onDone={() => { setShowForm(false); refresh() }} />}</CardContent></Card>}
          {isLoading ? <PageSkeleton variant="list" rows={4} title={false} /> : <RowList rows={rows} onOpen={setOpen} staff={false} />}
        </>
      ) : (
        <Tabs value={urlTab ?? 'queue'} onValueChange={setUrlTab}>
          <TabsList>
            <TabsTrigger value="queue">{L('Queue', 'الطابور')}</TabsTrigger>
            {can('complaints', 'create') && <TabsTrigger value="phone">{L('Record by phone', 'تسجيل من التليفون')}</TabsTrigger>}
            {can('complaints', 'export') && <TabsTrigger value="report">{L('Report', 'التقرير')}</TabsTrigger>}
          </TabsList>
          <TabsContent value="queue" className="mt-4 space-y-3">
            <FilterBar
              search={{ value: cf.q, onChange: (q) => setCf({ q }), placeholder: L('Search number, text, sender, student…', 'ابحث بالرقم أو الكلام أو الراسل أو الطالب…') }}
              quick={[
                { key: 'OPEN', active: status === 'OPEN', onClick: () => setCf({ status: 'OPEN' }), label: L('Open', 'المفتوحة') },
                { key: 'overdue', tone: 'red', active: extra === 'overdue', onClick: () => setCf({ extra: extra === 'overdue' ? '' : 'overdue' }), label: L('Late (past 24 h)', 'متأخرة (عدّت 24 ساعة)') },
                { key: 'mine', active: extra === 'mine', onClick: () => setCf({ extra: extra === 'mine' ? '' : 'mine' }), label: L('Responsible: me', 'المسؤول: أنا') },
                { key: 'ALL', active: status === 'ALL', onClick: () => setCf({ status: 'ALL' }), label: L('All', 'الكل') },
              ]}
              fields={[
                { key: 'status', label: L('Status', 'الحالة'), value: status === 'OPEN' || status === 'ALL' ? '' : status, onChange: (v) => setCf({ status: v || 'OPEN' }), options: ['NEW', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map((x) => ({ value: x, label: STATUS_LABEL[x] })) },
                { key: 'kind', label: L('Type', 'النوع'), value: cf.kind, onChange: (k) => setCf({ kind: k }), options: KINDS.map((k) => ({ value: k, label: KIND_LABEL[k] })) },
              ]}
              active={[status !== 'OPEN' ? status : '', cf.kind, cf.extra].filter(Boolean).length}
              onReset={() => resetCf()}
            />
            {isLoading ? <PageSkeleton variant="list" rows={6} title={false} /> : <RowList rows={rows} onOpen={setOpen} staff
              onStatus={can('complaints', 'update') ? async (id, status) => { await fetchApi(`/api/complaints/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); refresh() } : undefined} />}
          </TabsContent>
          <TabsContent value="phone" className="mt-4"><Card><CardContent className="pt-5"><NewMessageForm portal={false} onDone={refresh} /></CardContent></Card></TabsContent>
          <TabsContent value="report" className="mt-4"><ReportTab canEdit={can('complaints', 'export')} /></TabsContent>
        </Tabs>
      )}

      <Dialog open={!!open} onOpenChange={(o) => { if (!o) setOpen(null) }}>
        <DialogContent className="max-h-[90vh] sm:max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>{portal ? L('Your message', 'رسالتك') : L('Complaint', 'الشكوى')}</DialogTitle></DialogHeader>
          {open && <ComplaintThread id={open} staff={!portal} />}
        </DialogContent>
      </Dialog>
    </PageFrame>
  )
}
