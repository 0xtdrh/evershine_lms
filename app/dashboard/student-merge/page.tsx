'use client'

/**
 * X01 (owner 29/11): duplicate students. Tabs: possible duplicates (found by the system), requests (a manager approves),
 * history. Pick which record stays, see what will move, then ask (or merge at once when you approve merges yourself).
 */

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { browserLang, localizeMessage } from '@/lib/i18n/api-messages'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useUrlTab } from '@/hooks/use-url-tab'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { MERGE_STATUS_AR } from '@/lib/students/merge-rules'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { ArrowLeftRight, Copy, Loader2 } from 'lucide-react'

interface Cand { id: string; firstName: string; lastName: string; registrationNumber: string; dateOfBirth: string | null; campus: string | null; status: string | null; weight?: number; createdAt: string }
interface Pair { keep: Cand; dup: Cand; level: 'SURE' | 'LIKELY' | 'POSSIBLE'; key: string }
interface Brief { id: string; name: string; reg: string; campus: string | null; status: string }
interface Preview { keep: Brief; dup: Brief; moves: { table: string; rows: number }[]; clashes: { table: string; rows: number }[]; blockers: string[]; fill: string[] }
interface Merge { id: string; keepId: string; dupId: string; status: string; reason: string | null; keepName: string; dupName: string; keepReg: string; dupReg: string; requestedBy: string | null; decidedBy: string | null; decisionNote: string | null; createdAt: string; decidedAt: string | null; result: { moved?: Record<string, number>; dropped?: Record<string, number> } | null }

const LEVEL: Record<Pair['level'], [string, string, string]> = {
  SURE: ['Almost sure', 'غالبًا نفس الطفل', 'bg-rose-50 text-rose-700'],
  LIKELY: ['Likely', 'محتمل', 'bg-amber-50 text-amber-700'],
  POSSIBLE: ['Same name only', 'نفس الاسم بس', 'bg-slate-100 text-slate-600'],
}
/** Friendly names for what moves (database tables). */
const TABLE_AR: Record<string, string> = {
  attendance: 'حضور قديم', enrollmentattendancerecord: 'حضور الجروبات', studentenrollment: 'الجروبات', feeinvoice: 'الفواتير', feepayment: 'الدفعات',
  wallettransaction: 'حركات المحفظة', wallettopup: 'شحن المحفظة', walletwithdrawal: 'سحب من المحفظة', refund: 'الاسترداد', certificate: 'الشهادات',
  studentstamp: 'الأختام', _guardiantostudent: 'أولياء الأمور', _parenttostudent: 'أولياء الأمور', lessonprogress: 'تقدم الدروس', assignmentsubmission: 'الواجبات',
  quizattempt: 'الكويزات', waitinglistentry: 'قايمة الانتظار', contactlog: 'سجل التواصل', discountassignment: 'الخصومات', sessionfeedback: 'تقييم الحصص',
  renewalrequest: 'التجديد', studentrequest: 'طلبات التجميد', familymember: 'حساب العيلة',
  // 30/11: every table that points to a student has an Arabic name (the list is read from the database)
  absenceexcuse: 'اعتذارات الغياب', achievement: 'الإنجازات', announcementrecipient: 'الإعلانات', assignmentnotice: 'تنبيهات الواجبات', certificate_: 'الشهادات',
  complaint: 'الشكاوى', coursebooking: 'الحجوزات', courseunlock: 'الكورسات المفتوحة', dailyperformancescore: 'درجات يومية', diaryentry: 'اليوميات',
  enrollmenttypeauditlog: 'سجل التسجيل', examdatesheetoverride: 'مواعيد امتحانات قديمة', grouprulesacceptance: 'الموافقة على القواعد', grouptransfer: 'النقل بين الجروبات',
  guardianaccess: 'صلاحيات أولياء الأمور', h5presult: 'نتايج الأنشطة', invoicediscount: 'خصومات الفواتير', lessonstate: 'مكان الطالب في الدروس', lessonview: 'مشاهدات الدروس',
  onetoonerequest: 'طلبات One-to-One', onlinejoin: 'دخول الحصص الأونلاين', onlinepayment: 'الدفع الأونلاين', parentsurvey: 'استبيانات الأهالي', passportprint: 'طباعة الجواز',
  passportshare: 'مشاركة الجواز', paymentvoid: 'إلغاء الدفعات', penaltyassessment: 'الغرامات', profilemoment: 'لحظات البروفايل', projectupload: 'المشاريع',
  promotionrecord: 'الترقية', result: 'النتايج', sessionreportstudent: 'تقارير الحصص', sporteventparticipant: 'الفعاليات', studentexperience: 'الخبرات',
  studentfeecharge: 'الرسوم الإضافية', studentfeedbacksubmission: 'آراء الطالب', studentgoal: 'الأهداف', studentleaverequest: 'الإجازات', studentlessonunlock: 'دروس مفتوحة للطالب',
  studentpassport: 'الجواز', studentquery: 'استفسارات', studentsessionmode: 'طريقة الحضور', targetassignment: 'الأهداف', taskresult: 'نتايج المهام', teacherfeedback: 'ملاحظات المدرب',
  termresult: 'نتايج الترم', videoanswer: 'إجابات الفيديو', videoviewing: 'مشاهدة الفيديو المحمي', videowatch: 'دقايق المشاهدة',
}
const tName = (t: string) => L(t, TABLE_AR[t.toLowerCase()] ?? `بيانات تانية (${t})`)
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' }) : '—')

function MergeSheet({ a, b, onClose }: { a: { id: string; name: string; reg: string }; b: { id: string; name: string; reg: string }; onClose: () => void }) {
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const [keep, setKeep] = useState(a.id)
  const dup = keep === a.id ? b.id : a.id
  const [reason, setReason] = useState('')
  const { data: p, isLoading, error } = useQuery({ queryKey: ['merge-preview', keep, dup], queryFn: () => fetchApi<Preview>(`/api/student-merge/preview?keep=${keep}&dup=${dup}`) })
  const ask = useMutation({
    mutationFn: () => fetchApi<{ status: string }>('/api/student-merge', { method: 'POST', body: JSON.stringify({ keepId: keep, dupId: dup, reason: reason || null }) }),
    onSuccess: (r) => { notify.success(r.status === 'DONE' ? L('Merged', 'اتدمجوا') : L('Sent to the manager', 'اتبعت للمدير يوافق')); qc.invalidateQueries({ queryKey: ['merges'] }); onClose() },
    onError: (e: Error) => notify.error(e.message),
  })
  const opt = (x: typeof a) => (
    <label key={x.id} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 ${keep === x.id ? 'border-[#1E7FA0] bg-sky-50' : 'border-slate-200'}`}>
      <input type="radio" checked={keep === x.id} onChange={() => setKeep(x.id)} />
      <span className="text-sm"><b>{x.name}</b> <span className="text-xs text-slate-500">{x.reg}</span></span>
    </label>
  )
  return (
    <BottomSheet open onClose={onClose} title={L('Merge two records', 'دمج سجلين لنفس الطفل')}>
      <div className="space-y-3 text-sm">
        <p className="font-medium text-slate-800">{L('Which record stays?', 'أنهي سجل يفضل؟')}</p>
        <div className="space-y-2">{opt(a)}{opt(b)}</div>
        {isLoading && <Loader2 className="h-5 w-5 animate-spin text-slate-400" />}
        {error && <p className="text-rose-600">{(error as Error).message}</p>}
        {p && (
          <>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="mb-1 font-medium text-slate-800">{L(`Moves from ${p.dup.reg} to ${p.keep.reg}:`, `هيتنقل من ${p.dup.reg} لـ ${p.keep.reg}:`)}</p>
              {p.moves.length ? <ul className="space-y-0.5 text-xs text-slate-700">{p.moves.map((m) => <li key={m.table}>{tName(m.table)}: {m.rows}</li>)}</ul> : <p className="text-xs text-slate-500">{L('Nothing — the copy is empty.', 'مفيش حاجة — النسخة فاضية.')}</p>}
              {p.fill.length > 0 && <p className="mt-1 text-xs text-slate-600">{L(`Empty fields filled from the copy: ${p.fill.length}`, `خانات فاضية هتتملا من النسخة التانية: ${p.fill.length}`)}</p>}
              {p.clashes.filter((c) => !c.table.startsWith('_')).length > 0 && <p className="mt-1 text-xs text-amber-700">{L('Repeated rows (same day / same lesson) keep the stayed record\'s copy: ', 'الحاجات المتكررة (نفس اليوم / نفس الدرس) هيفضل منها اللي في السجل الباقي: ')}{p.clashes.filter((c) => !c.table.startsWith('_')).map((c) => `${tName(c.table)} ${c.rows}`).join('، ')}</p>}
            </div>
            <p className="text-xs text-slate-600">{L('The other record is removed and its sign-in is switched off. This cannot be undone.', 'السجل التاني هيتشال ودخوله هيتقفل. الخطوة دي مش بترجع.')}</p>
            {p.blockers.length > 0 && <div className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700">{p.blockers.map((b) => <p key={b}>{localizeMessage(b, browserLang())}</p>)}</div>}
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={L('Why (e.g. the mother and the father both signed up)', 'السبب (مثلاً الأم والأب سجّلوا الاتنين)')} maxLength={300} />
            <Button className="min-h-11 w-full" disabled={ask.isPending || p.blockers.length > 0} onClick={() => ask.mutate()}>
              {ask.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {can('student_merge', 'approve') ? L('Merge now', 'ادمج دلوقتي') : L('Ask the manager to merge', 'اطلب الدمج من المدير')}
            </Button>
          </>
        )}
      </div>
    </BottomSheet>
  )
}

/** S70 (owner 29/11): merge two students by their registration numbers when the system did not find them (the name was
 * written very differently). The same merge sheet, checks and approval as a found pair. */
function ManualPick() {
  const [regA, setRegA] = useState('')
  const [regB, setRegB] = useState('')
  const [busy, setBusy] = useState(false)
  const [pair, setPair] = useState<{ a: { id: string; name: string; reg: string }; b: { id: string; name: string; reg: string } } | null>(null)
  type S = { id: string; firstName: string; lastName: string; registrationNumber: string }
  const findOne = async (reg: string): Promise<S | null> => {
    const r = await fetchApi<S[] | { data?: S[]; items?: S[] }>(`/api/students?search=${encodeURIComponent(reg)}&limit=5`)
    const list = Array.isArray(r) ? r : (r.data ?? r.items ?? [])
    return list.find((x) => x.registrationNumber.toLowerCase() === reg.toLowerCase()) ?? null
  }
  const go = async () => {
    const a = regA.trim(), b = regB.trim()
    if (!a || !b) return notify.error(L('Write both registration numbers', 'اكتب رقم القيد للاتنين'))
    if (a.toLowerCase() === b.toLowerCase()) return notify.error(L('The two numbers are the same', 'الرقمين زي بعض'))
    setBusy(true)
    try {
      const [x, y] = await Promise.all([findOne(a), findOne(b)])
      if (!x || !y) return notify.error(L(`Not found: ${!x ? a : b}`, `مالقيناش: ${!x ? a : b}`))
      setPair({ a: { id: x.id, name: `${x.firstName} ${x.lastName}`, reg: x.registrationNumber }, b: { id: y.id, name: `${y.firstName} ${y.lastName}`, reg: y.registrationNumber } })
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Card><CardContent className="space-y-2 pt-4">
      <p className="text-sm font-semibold text-slate-800">{L('Merge by registration number', 'دمج برقم القيد')}</p>
      <p className="text-xs text-slate-500">{L('For a child the system did not catch (the name was written very differently).', 'لطفل السيستم مالقاهوش متكرر (الاسم مكتوب بطريقة مختلفة خالص).')}</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <Input dir="ltr" placeholder="TN/2026/0001" value={regA} onChange={(e) => setRegA(e.target.value)} aria-label={L('First registration number', 'رقم القيد الأول')} className="h-11" />
        <Input dir="ltr" placeholder="TN/2026/0002" value={regB} onChange={(e) => setRegB(e.target.value)} aria-label={L('Second registration number', 'رقم القيد التاني')} className="h-11" />
        <Button className="min-h-11" disabled={busy} onClick={go}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : L('Find and compare', 'دوّر وقارن')}</Button>
      </div>
      {pair && <MergeSheet a={pair.a} b={pair.b} onClose={() => setPair(null)} />}
    </CardContent></Card>
  )
}

function PairsTab() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['merges', 'pairs'], queryFn: () => fetchApi<Pair[]>('/api/student-merge?view=pairs') })
  const [open, setOpen] = useState<Pair | null>(null)
  const notSame = useMutation({
    mutationFn: (p: Pair) => fetchApi('/api/student-merge/not-same', { method: 'POST', body: JSON.stringify({ aId: p.keep.id, bId: p.dup.id }) }),
    onSuccess: () => { notify.success(L('Noted — they will not show again', 'تمام — مش هيظهروا تاني')); qc.invalidateQueries({ queryKey: ['merges'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading) return <PageSkeleton variant="cards" rows={3} title={false} />
  if (!data?.length) return <Card><CardContent className="py-8 text-center text-sm text-slate-500">{L('No possible duplicates found.', 'مفيش طلاب شكلهم متكررين.')}</CardContent></Card>
  const who = (c: Cand) => (
    <Link href={`/dashboard/students/${c.id}`} className="block min-w-0 flex-1 rounded-lg p-2 hover:bg-slate-50">
      <span className="block truncate font-semibold text-slate-900">{c.firstName} {c.lastName}</span>
      <span className="block text-xs text-slate-500">{c.registrationNumber}{c.campus ? ` · ${c.campus}` : ''}</span>
      <span className="block text-xs text-slate-500">{L('Born', 'ميلاد')}: {day(c.dateOfBirth)} · {L('Added', 'اتسجل')}: {day(c.createdAt)}</span>
    </Link>
  )
  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500">{L('Found by the same name + birth date, or the same first name + a parent phone. Brothers and sisters never show here.', 'السيستم بيدوّر على نفس الاسم + تاريخ الميلاد، أو نفس الاسم الأول + موبايل ولي الأمر. الإخوات مش بيظهروا هنا.')}</p>
      {data.map((p) => (
        <Card key={p.key}><CardContent className="space-y-2 pt-4">
          <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${LEVEL[p.level][2]}`}>{L(LEVEL[p.level][0], LEVEL[p.level][1])}</span>
          <div className="flex items-stretch gap-1">{who(p.keep)}<ArrowLeftRight className="mt-4 h-4 w-4 shrink-0 text-slate-400" aria-hidden />{who(p.dup)}</div>
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-10 flex-1" onClick={() => setOpen(p)}>{L('Merge…', 'دمج…')}</Button>
            <Button variant="outline" className="min-h-10 flex-1" disabled={notSame.isPending} onClick={() => notSame.mutate(p)}>{L('Not the same child', 'مش نفس الطفل')}</Button>
          </div>
        </CardContent></Card>
      ))}
      {open && <MergeSheet a={{ id: open.keep.id, name: `${open.keep.firstName} ${open.keep.lastName}`, reg: open.keep.registrationNumber }} b={{ id: open.dup.id, name: `${open.dup.firstName} ${open.dup.lastName}`, reg: open.dup.registrationNumber }} onClose={() => setOpen(null)} />}
    </div>
  )
}

function RequestsTab({ view }: { view: 'requests' | 'history' }) {
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const [note, setNote] = useState<Record<string, string>>({})
  const { data, isLoading } = useQuery({ queryKey: ['merges', view], queryFn: () => fetchApi<Merge[]>(`/api/student-merge?view=${view}`) })
  const decide = useMutation({
    mutationFn: (x: { id: string; approve: boolean }) => fetchApi(`/api/student-merge/${x.id}`, { method: 'POST', body: JSON.stringify({ approve: x.approve, note: note[x.id] || null }) }),
    onSuccess: (_r, x) => { notify.success(x.approve ? L('Merged', 'اتدمجوا') : L('Rejected', 'اترفض')); qc.invalidateQueries({ queryKey: ['merges'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading) return <PageSkeleton variant="list" rows={3} title={false} />
  if (!data?.length) return <Card><CardContent className="py-8 text-center text-sm text-slate-500">{view === 'requests' ? L('No requests waiting.', 'مفيش طلبات مستنية.') : L('Nothing yet.', 'لسه مفيش.')}</CardContent></Card>
  return (
    <div className="space-y-3">
      {data.map((m) => (
        <Card key={m.id}><CardContent className="space-y-2 pt-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-slate-900">{m.dupName} <span className="text-xs font-normal text-slate-500">{m.dupReg}</span> ← {m.keepName} <span className="text-xs font-normal text-slate-500">{m.keepReg}</span></p>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{L(m.status, MERGE_STATUS_AR[m.status] ?? m.status)}</span>
          </div>
          <p className="text-xs text-slate-500">{L('Asked by', 'طلبها')}: {m.requestedBy ?? '—'} · {day(m.createdAt)}{m.decidedBy ? ` · ${L('Decided by', 'قررها')}: ${m.decidedBy}` : ''}</p>
          {m.reason && <p className="text-xs text-slate-700">{m.reason}</p>}
          {m.decisionNote && <p className="text-xs text-slate-600">{m.decisionNote}</p>}
          {m.result?.moved && <p className="text-xs text-slate-600">{Object.entries(m.result.moved).map(([t, n]) => `${tName(t)} ${n}`).join('، ')}</p>}
          {view === 'requests' && m.status === 'PENDING' && can('student_merge', 'approve') && (
            <div className="space-y-2">
              <Link href={`/dashboard/students/${m.keepId}`} className="text-xs text-[#1E7FA0] underline">{L('Open the kept record', 'افتح السجل الباقي')}</Link>
              <Input value={note[m.id] ?? ''} onChange={(e) => setNote({ ...note, [m.id]: e.target.value })} placeholder={L('Note (optional)', 'ملاحظة (اختياري)')} maxLength={300} />
              <div className="flex gap-2">
                <Button className="min-h-10 flex-1" disabled={decide.isPending} onClick={() => decide.mutate({ id: m.id, approve: true })}>{L('Merge', 'وافق وادمج')}</Button>
                <Button variant="outline" className="min-h-10 flex-1" disabled={decide.isPending} onClick={() => decide.mutate({ id: m.id, approve: false })}>{L('Reject', 'ارفض')}</Button>
              </div>
            </div>
          )}
        </CardContent></Card>
      ))}
    </div>
  )
}

export default function StudentMergePage() {
  const { dir } = useI18n()
  const [tab, setTab] = useUrlTab()
  const { can, ready } = useMyPermissions()
  if (!ready) return <PageSkeleton variant="cards" rows={3} />
  if (!can('student_merge', 'read')) return <AccessDenied title={L('Duplicate students', 'الطلاب المكررين')} message={L('You do not have access to duplicate students.', 'مش عندك صلاحية للطلاب المكررين.')} />
  return (
    <div className="space-y-4" dir={dir}>
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Copy className="h-7 w-7 text-[#1E7FA0]" /> {L('Duplicate students', 'الطلاب المكررين')}</h1>
      <Tabs value={tab ?? 'pairs'} onValueChange={setTab}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="pairs">{L('Possible duplicates', 'ممكن يكونوا مكررين')}</TabsTrigger>
          <TabsTrigger value="requests">{L('Requests', 'الطلبات')}</TabsTrigger>
          <TabsTrigger value="history">{L('History', 'اللي اتعمل')}</TabsTrigger>
        </TabsList>
        <TabsContent value="pairs" className="mt-4 space-y-3">{can('student_merge', 'create') && <ManualPick />}<PairsTab /></TabsContent>
        <TabsContent value="requests" className="mt-4"><RequestsTab view="requests" /></TabsContent>
        <TabsContent value="history" className="mt-4"><RequestsTab view="history" /></TabsContent>
      </Tabs>
    </div>
  )
}
