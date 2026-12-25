'use client'

/**
 * Phase 2 (owner 28/11): staff side of freeze / stop / change requests. Call the family first (contact log on the student
 * page), then: confirm / staying / reject. Money or an exception goes to a manager (student_requests:approve). Returns:
 * the family picked a group → confirm. Tabs: requests, frozen now, all, report, settings.
 */

import { waHref } from '@/lib/ui/whatsapp'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, dayName, useI18n } from '@/lib/i18n/client'
import { compactSlots } from '@/lib/groups/slot-text'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { useUrlTab } from '@/hooks/use-url-tab'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { StopsToConfirm } from '@/components/students/StudentStopCard'
import { AccessDenied } from '@/components/AccessDenied'
import { EXCEPTION_LABEL, KIND_LABEL, REASON_LABEL, type Kind } from '@/lib/student-requests/rules'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Loader2, MessageCircle, PauseCircle, Phone } from 'lucide-react'

interface Sug { id: string; label: string; place: string; online: boolean; gap: number; fit: string; ok: boolean; full: boolean; slots: { dayOfWeek: number; time: string }[] }
interface Row {
  id: string; kind: Kind; status: string; reason: string; note: string | null; timing: string; returnDate: string | null; wantedMode: string | null
  effectiveAt: string | null; returnLabel: string | null; returnSession: number | null; backAskedAt: string | null; returnedAt: string | null; expiredAt: string | null
  decisionNote: string | null; createdAt: string; studentId: string
  student: { id: string; firstName: string; lastName: string; registrationNumber: string; campus: { name: string } | null; guardians: { id: string; firstName: string; phoneNumber: string }[] } | null
  levelId: string | null
  group: string | null; target: string | null; back: string | null; needs: string[]; suggestions: Sug[]
}
interface Report { months: number; active: number; frozen: number; stopped: number; returned: number; leftInPeriod: number; frozenPct: number; stoppedPct: number; returnPct: number; byReason: { kind: string; reason: string; count: number }[] }
interface Settings { allowMidCycle: boolean; allowRefund: boolean; freezeMaxDays: number; freezePerYear: number; adultAge: number; reminderDays: number; graceDays: number }

const R = REASON_LABEL as Record<string, { en: string; ar: string }>
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' }) : '—')
const MODE: Record<string, [string, string]> = { ONLINE: ['Online', 'أونلاين'], ONE_TO_ONE: ['One-to-One', 'One-to-One'], RECORDED: ['Recorded', 'مسجّل'], BRANCH: ['Another branch', 'فرع تاني'] }

function RequestCard({ r, canApprove, refresh }: { r: Row; canApprove: boolean; refresh: () => void }) {
  const { locale } = useI18n()
  const [note, setNote] = useState('')
  const [target, setTarget] = useState('')
  const act = useMutation({
    mutationFn: (b: { url: string; method: string; body: unknown }) => fetchApi<{ status?: string; needs?: string[]; waitlisted?: boolean; refundNote?: string }>(b.url, { method: b.method, body: JSON.stringify(b.body) }),
    onSuccess: (v) => { notify.success(v?.status === 'APPROVAL' ? L('Sent to the manager for approval', 'اتبعت للمدير يوافق') : v?.waitlisted ? L('The group is full: on its waiting list', 'الجروب مليان: اتحط في الانتظار') : L('Done', 'تم'), v?.refundNote ? { description: (L('en', 'ar') === 'ar' ? v.refundNote.split(' · ')[1] : v.refundNote.split(' · ')[0]) ?? v.refundNote } : undefined); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const name = r.student ? `${r.student.firstName} ${r.student.lastName}` : ''
  const returning = r.status === 'DONE' && r.backAskedAt && !r.returnedAt
  return (
    <Card className={r.status === 'APPROVAL' ? 'border-amber-300' : returning ? 'border-sky-300' : ''}>
      <CardContent className="space-y-2 pt-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link href={`/dashboard/students/${r.studentId}`} className="font-semibold text-slate-900 hover:underline">{name} <span className="text-xs font-normal text-slate-500">· {r.student?.registrationNumber} · {r.student?.campus?.name}</span></Link>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{returning ? L('Wants to come back', 'عايز يرجع') : L(KIND_LABEL[r.kind].en, KIND_LABEL[r.kind].ar)}</span>
        </div>
        <p className="text-slate-700">{r.group ?? L('All groups', 'كل الجروبات')} · {L(R[r.reason]?.en ?? r.reason, R[r.reason]?.ar ?? r.reason)} · {r.timing === 'NOW' ? L('from now', 'من دلوقتي') : L('end of the paid month', 'آخر الشهر المدفوع')}{r.returnDate ? ` · ${L('back', 'رجوع')} ${day(r.returnDate)}` : ''}{r.wantedMode ? ` · ${L(MODE[r.wantedMode][0], MODE[r.wantedMode][1])}` : ''}{r.target ? ` → ${r.target}` : ''}</p>
        {r.note && <p className="rounded-lg bg-slate-50 p-2 text-slate-600">“{r.note}”</p>}
        {r.needs.length > 0 && <p className="text-xs text-amber-800">⚠ {L('Needs a manager:', 'محتاج موافقة المدير:')} {r.needs.map((n) => L(EXCEPTION_LABEL[n]?.en ?? n, EXCEPTION_LABEL[n]?.ar ?? n)).join('، ')}</p>}
        {!['PENDING', 'APPROVAL'].includes(r.status) && (
          <p className="text-xs font-medium text-slate-700">
            {r.status === 'DONE' ? `✓ ${L('Done', 'اتعمل')}${r.effectiveAt ? ` · ${L('from', 'من')} ${day(r.effectiveAt)}` : ''}` : r.status === 'KEPT' ? L('They stayed', 'قرروا يكمّلوا') : r.status === 'REJECTED' ? L('Rejected', 'اترفض') : L('Cancelled by the family', 'العيلة لغته')}
            {r.returnedAt ? ` · ${L('came back', 'رجع')} ${day(r.returnedAt)}` : ''}{r.expiredAt ? ` · ${L('became a stop', 'اتحوّل إيقاف')}` : ''}{r.decisionNote ? ` · “${r.decisionNote}”` : ''}
          </p>
        )}
        {r.returnLabel && <p className="text-xs text-slate-500">{L('Return point:', 'نقطة الرجوع:')} {r.returnLabel}{r.returnSession ? ` · ${L(`session ${r.returnSession}`, `الحصة ${r.returnSession}`)}` : ''}</p>}

        {/* S63 (28/11): call / WhatsApp the family; the contact is logged on the student by itself */}
        {(r.status === 'PENDING' || r.status === 'APPROVAL') && r.student?.guardians?.[0]?.phoneNumber && (
          <div className="flex flex-wrap gap-2">
            {(['CALL', 'WHATSAPP'] as const).map((ch) => {
              const g = r.student!.guardians[0]
              const phone = g.phoneNumber.replace(/\D/g, '')
              const href = ch === 'CALL' ? `tel:${phone}` : waHref(phone, `أهلاً ${g.firstName}، معاك TechNova بخصوص طلب ${KIND_LABEL[r.kind].ar} لـ ${r.student!.firstName}.`)
              return (
                <a key={ch} href={href} target={ch === 'WHATSAPP' ? '_blank' : undefined} rel="noreferrer"
                  onClick={() => { void fetchApi('/api/contact-logs', { method: 'POST', body: JSON.stringify({ studentId: r.studentId, guardianId: g.id, channel: ch, direction: 'OUT', reason: 'OTHER', summary: `${KIND_LABEL[r.kind].ar} — ${ch === 'CALL' ? 'مكالمة' : 'واتساب'} بخصوص الطلب`, auto: true }) }).catch(() => undefined) }}
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  {ch === 'CALL' ? <Phone className="h-3.5 w-3.5" /> : <MessageCircle className="h-3.5 w-3.5" />} {ch === 'CALL' ? L('Call', 'اتصل') : L('WhatsApp', 'واتساب')} {g.firstName}
                </a>
              )
            })}
            {/* S64: a One-to-One instead — the booking opens with the student and the level chosen */}
            {r.levelId && (r.kind === 'CHANGE' || r.reason === 'TIME') && (
              <Link href={`/dashboard/one-to-one?student=${r.studentId}&level=${r.levelId}`} className="inline-flex min-h-9 items-center rounded-lg border border-[#1E7FA0] px-3 text-xs font-medium text-[#0B3A5B] hover:bg-sky-50">{L('Book a One-to-One', 'احجز One-to-One')}</Link>
            )}
          </div>
        )}
        {r.status === 'PENDING' && (
          <div className="space-y-2 border-t pt-2">
            <p className="text-xs text-slate-500">{L('Call the family first with the buttons above (the call is logged by itself) — maybe another time, a freeze instead of a stop, or a One-to-One keeps them.', 'كلّم العيلة الأول من الزراير اللي فوق (المكالمة بتتسجل لوحدها) — ممكن معاد تاني، أو تجميد بدل إيقاف، أو One-to-One يخلّيهم يكمّلوا.')}</p>
            {r.kind === 'CHANGE' && r.suggestions.length > 0 && (
              <select className="h-10 w-full rounded-lg border px-2 text-sm" value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">{r.target ? L(`Keep the family's choice (${r.target})`, `اختيار العيلة (${r.target})`) : L('Choose the new group', 'اختار الجروب الجديد')}</option>
                {r.suggestions.filter((s) => s.ok).map((s) => <option key={s.id} value={s.id}>{s.label} · {s.online ? L('Online', 'أونلاين') : s.place}{s.slots?.length ? ` · ${compactSlots(s.slots, dayName, locale === 'ar')}` : ''} · {s.gap === 0 ? L('same point', 'نفس النقطة') : s.gap > 0 ? `+${s.gap}` : s.gap}{s.full ? ` · ${L('full', 'مليان')}` : ''}</option>)}
              </select>
            )}
            <Input placeholder={L('Note (required to reject)', 'ملاحظة (لازم مع الرفض)')} value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ url: `/api/student-requests/${r.id}`, method: 'PATCH', body: { action: 'CONFIRM', note: note || null, targetGroupId: target || null } })}>{L('Confirm', 'تأكيد')}</Button>
              <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ url: `/api/student-requests/${r.id}`, method: 'PATCH', body: { action: 'KEEP', note: note || null } })}>{L('They are staying', 'قرروا يكمّلوا')}</Button>
              <Button size="sm" variant="ghost" className="text-rose-600" disabled={act.isPending || !note.trim()} onClick={() => act.mutate({ url: `/api/student-requests/${r.id}`, method: 'PATCH', body: { action: 'REJECT', note } })}>{L('Reject', 'رفض')}</Button>
            </div>
          </div>
        )}
        {r.status === 'APPROVAL' && (
          canApprove ? (
            <div className="flex flex-wrap gap-2 border-t pt-2">
              <Input className="flex-1" placeholder={L('Note (optional)', 'ملاحظة (اختياري)')} value={note} onChange={(e) => setNote(e.target.value)} />
              <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ url: `/api/student-requests/${r.id}/approve`, method: 'POST', body: { approve: true, note: note || null } })}>{L('Approve', 'موافقة')}</Button>
              <Button size="sm" variant="ghost" className="text-rose-600" disabled={act.isPending} onClick={() => act.mutate({ url: `/api/student-requests/${r.id}/approve`, method: 'POST', body: { approve: false, note: note || null } })}>{L('Refuse', 'رفض')}</Button>
            </div>
          ) : <p className="border-t pt-2 text-xs text-amber-800">{L('Waiting for a manager.', 'مستني موافقة المدير.')}</p>
        )}
        {returning && (
          <div className="flex flex-wrap items-center gap-2 border-t pt-2">
            <span className="text-xs text-slate-600">{L('The family chose:', 'العيلة اختارت:')} <b>{r.back}</b></span>
            <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ url: `/api/student-requests/${r.id}/return`, method: 'PATCH', body: {} })}>{L('Confirm the return', 'أكّد الرجوع')}</Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function List({ status, canApprove }: { status: string; canApprove: boolean }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['student-requests', status], queryFn: () => fetchApi<Row[]>(`/api/student-requests?status=${status}`) })
  const refresh = () => qc.invalidateQueries({ queryKey: ['student-requests'] })
  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
  if (!data?.length) return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">{status === 'FROZEN' ? L('Nobody is frozen now.', 'مفيش حد متجمّد دلوقتي') : L('No requests.', 'مفيش طلبات')}</p>
  if (status === 'FROZEN') return (
    <div className="space-y-2">{data.map((r) => (
      <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-white p-3 text-sm">
        <Link href={`/dashboard/students/${r.studentId}`} className="font-medium hover:underline">{r.student?.firstName} {r.student?.lastName}</Link>
        <span className="text-xs text-slate-600">{r.returnLabel} · {L('back', 'رجوع')} {day(r.returnDate)}{r.backAskedAt ? ` · ${L('asked to come back', 'طلب يرجع')}` : ''}</span>
      </div>
    ))}</div>
  )
  return <div className="space-y-3">{data.map((r) => <RequestCard key={r.id} r={r} canApprove={canApprove} refresh={refresh} />)}</div>
}

function ReportTab() {
  const [months, setMonths] = useState(6)
  const { data } = useQuery({ queryKey: ['student-requests-report', months], queryFn: () => fetchApi<Report>(`/api/student-requests/report?months=${months}`) })
  if (!data) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
  const tile = (v: string, t: string) => <div className="rounded-xl bg-slate-100 p-3 text-center"><p className="text-2xl font-bold text-slate-900">{v}</p><p className="text-xs text-slate-600">{t}</p></div>
  return (
    <div className="space-y-4">
      <select className="h-9 rounded-lg border px-2 text-sm" value={months} onChange={(e) => setMonths(Number(e.target.value))}>{[1, 3, 6, 12].map((m) => <option key={m} value={m}>{L(m === 1 ? 'Last month' : `Last ${m} months`, m === 1 ? 'آخر شهر' : `آخر ${arCount(m, AR_NOUN.month)}`)}</option>)}</select>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tile(`${data.frozenPct}%`, L(`Frozen now (${data.frozen})`, `متجمّد دلوقتي (${data.frozen})`))}
        {tile(`${data.stoppedPct}%`, L(`Stopped (${data.stopped})`, `موقّف (${data.stopped})`))}
        {tile(`${data.returnPct}%`, L(`Came back (${data.returned} of ${data.leftInPeriod})`, `رجعوا (${data.returned} من ${data.leftInPeriod})`))}
        {tile(String(data.active), L('Active students', 'طلاب شغّالين'))}
      </div>
      <Card><CardHeader className="pb-2"><CardTitle className="text-base">{L('Why', 'الأسباب')}</CardTitle></CardHeader><CardContent className="space-y-1 text-sm">
        {!data.byReason.length ? <p className="text-slate-500">—</p> : data.byReason.sort((a, b) => b.count - a.count).map((b) => (
          <div key={b.kind + b.reason} className="flex justify-between border-b border-slate-100 py-1"><span>{L(KIND_LABEL[b.kind as Kind]?.en ?? b.kind, KIND_LABEL[b.kind as Kind]?.ar ?? b.kind)} · {L(R[b.reason]?.en ?? b.reason, R[b.reason]?.ar ?? b.reason)}</span><b>{b.count}</b></div>
        ))}
      </CardContent></Card>
    </div>
  )
}

function SettingsTab({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['student-requests-settings'], queryFn: () => fetchApi<Settings>('/api/student-requests/settings') })
  const [s, setS] = useState<Settings | null>(null)
  useEffect(() => { if (data) setS(data) }, [data])
  const save = useMutation({ mutationFn: () => fetchApi('/api/student-requests/settings', { method: 'PUT', body: JSON.stringify(s) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['student-requests-settings'] }) }, onError: (e: Error) => notify.error(e.message) })
  if (!s) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
  const box = (k: 'allowMidCycle' | 'allowRefund', t: string) => <label className="flex min-h-10 items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.checked })} /> {t}</label>
  const num = (k: 'freezeMaxDays' | 'freezePerYear' | 'adultAge' | 'reminderDays' | 'graceDays', t: string) => <label className="flex items-center gap-2">{t} <Input type="number" className="h-8 w-20" disabled={!canEdit} value={s[k]} onChange={(e) => setS({ ...s, [k]: Number(e.target.value) || 0 })} /></label>
  return (
    <Card><CardContent className="space-y-3 pt-4 text-sm">
      {box('allowMidCycle', L('A freeze / stop may start in the middle of the paid month (else: at its end; earlier needs a manager)', 'التجميد / الإيقاف ممكن يبدأ في نص الشهر المدفوع (وإلا: آخره؛ قبلها محتاج موافقة المدير)'))}
      {box('allowRefund', L('Money of the rest of the month comes back as wallet credit (else: no refund of money already paid)', 'فلوس باقي الشهر ترجع رصيد في المحفظة (وإلا: مفيش رجوع لفلوس اتدفعت)'))}
      {num('freezeMaxDays', L('Longest freeze (days)', 'أطول تجميد (يوم)'))}
      {num('freezePerYear', L('Freezes a year', 'مرات التجميد في السنة'))}
      {num('reminderDays', L('Remind the family before the return day (days)', 'تذكير العيلة قبل يوم الرجوع (يوم)'))}
      {num('graceDays', L('A freeze becomes a stop after (days past the return day)', 'التجميد يتحوّل إيقاف بعد (يوم بعد يوم الرجوع)'))}
      {num('adultAge', L('A student this age or older sends his own requests (or one with no parent)', 'الطالب من السن ده أو أكبر يبعت طلباته بنفسه (أو اللي مالوش ولي أمر)'))}
      {canEdit && <Button disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'حفظ')}</Button>}
    </CardContent></Card>
  )
}

export default function StudentRequestsPage() {
  const { dir } = useI18n()
  const [tab, setTab] = useUrlTab()
  const { can, ready } = useMyPermissions()
  if (!ready) return null
  if (!can('student_requests', 'read')) return <AccessDenied title={L('Student requests', 'طلبات الطلاب')} message={L('You do not have access to student requests.', 'مش عندك صلاحية لطلبات الطلاب.')} />
  const canApprove = can('student_requests', 'approve')
  return (
    <div className="space-y-4" dir={dir}>
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><PauseCircle className="h-7 w-7 text-[#1E7FA0]" /> {L('Freeze, stop and change requests', 'طلبات التجميد والإيقاف والتغيير')}</h1>
      <StopsToConfirm />
      <Tabs value={tab ?? 'open'} onValueChange={setTab}>
        <TabsList className="flex w-full justify-start overflow-x-auto">
          <TabsTrigger value="open">{L('To answer', 'مستنية رد')}</TabsTrigger>
          <TabsTrigger value="frozen">{L('Frozen now', 'المتجمّدين')}</TabsTrigger>
          <TabsTrigger value="all">{L('All', 'الكل')}</TabsTrigger>
          <TabsTrigger value="report">{L('Report', 'التقرير')}</TabsTrigger>
          <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>
        </TabsList>
        <TabsContent value="open" className="mt-4"><List status="OPEN" canApprove={canApprove} /></TabsContent>
        <TabsContent value="frozen" className="mt-4"><List status="FROZEN" canApprove={canApprove} /></TabsContent>
        <TabsContent value="all" className="mt-4"><List status="ALL" canApprove={canApprove} /></TabsContent>
        <TabsContent value="report" className="mt-4"><ReportTab /></TabsContent>
        <TabsContent value="settings" className="mt-4"><SettingsTab canEdit={canApprove} /></TabsContent>
      </Tabs>
    </div>
  )
}
