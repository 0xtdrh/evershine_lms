'use client'

import { ICONS } from '@/lib/ui/icons'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { FilterBar } from '@/components/ui/filter-bar'
import { useUrlFilters } from '@/hooks/use-url-filters'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { ApiErrorView } from '@/components/ApiErrorView'
import { useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Loader2, RefreshCcw } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

type Status = 'PENDING' | 'YES' | 'NO'
interface StudentRow {
  requestId: string
  studentId: string
  name: string
  firstName: string
  registrationNumber: string
  guardian: { id: string; name: string; phone: string } | null
  status: Status
  reason: string | null
  reasonNote: string | null
  respondedVia: 'PARENT' | 'STAFF' | null
  respondedAt: string | null
  earlyDiscount: boolean
}
interface GroupRow { id: string; label: string; campus: string; course: string | null; level: string | null; counts: { yes: number; no: number; pending: number }; students: StudentRow[] }
interface Data { settings: { sessionsBefore: number; autoAdvance?: boolean }; churn: { since: string; total: number; reasons: Record<string, number> }; groups: GroupRow[] }

// 2026-10-25: reasons in the screen language (getters keep the Record shape)
const REASONS: Record<string, string> = {
  get PRICE() { return L('Price', 'السعر') }, get TIME() { return L('Time / schedule', 'المواعيد') }, get LEVEL() { return L('Level / content', 'المستوى / المحتوى') },
  get TRAVEL() { return L('Travel / moving', 'سفر / نقل') }, get OTHER() { return L('Other', 'سبب تاني') },
}
const STATUS_STYLE: Record<Status, string> = {
  YES: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  NO: 'border-slate-200 bg-slate-100 text-slate-600',
  PENDING: 'border-amber-200 bg-amber-50 text-amber-700',
}
const wa = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, '').replace(/^0/, '20')}?text=${encodeURIComponent(text)}`

/** Who continues next month: parents' answers per group, WhatsApp reminders, churn reasons (phase A). */
export default function RenewalsPage() {
  useI18n() // re-render on a language switch
  const qc = useQueryClient()
  const { data: session } = useSession()
  const { data: perms } = useQuery({
    queryKey: ['my-permissions', session?.user?.role],
    queryFn: () => fetchApi<{ permissions: Record<string, string[]> }>('/api/me/permissions'),
    staleTime: 60_000,
    enabled: !!session?.user?.role,
  })
  const canUpdate = !!perms?.permissions?.renewals?.includes('update')
  const canSettings = !!perms?.permissions?.finance_settings?.includes('update')
  const { data, isLoading, error } = useQuery({ queryKey: ['renewals'], queryFn: () => fetchApi<Data>('/api/renewals') })
  const [answer, setAnswer] = useState<{ row: StudentRow; value: 'YES' | 'NO' } | null>(null)
  const [reason, setReason] = useState('PRICE')
  const [note, setNote] = useState('')
  const [before, setBefore] = useState<string>('')
  const [showSettings, setShowSettings] = useState(false)
  // S110: filters in the link — search (student / group), answer, branch, course
  const [f, setF, resetF] = useUrlFilters({ q: '', answer: '', campus: '', course: '' })
  const allGroups = data?.groups ?? []
  const shownGroups = allGroups
    .filter((g) => (!f.campus || g.campus === f.campus) && (!f.course || g.course === f.course))
    .map((g) => {
      const q = f.q.trim().toLowerCase()
      const groupHit = !!q && g.label.toLowerCase().includes(q)
      return { ...g, students: g.students.filter((st) => (!f.answer || st.status === f.answer) && (!q || groupHit || st.name.toLowerCase().includes(q) || st.registrationNumber.toLowerCase().includes(q))) }
    })
    .filter((g) => g.students.length > 0)
  const everyStudent = allGroups.flatMap((g) => g.students)
  const opts = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort().map((x) => ({ value: x, label: x }))

  const save = useMutation({
    mutationFn: () => fetchApi(`/api/renewals/${answer!.row.requestId}`, { method: 'PATCH', body: JSON.stringify({ answer: answer!.value, reason: answer!.value === 'NO' ? reason : null, note: note.trim() || null }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setAnswer(null); setNote(''); qc.invalidateQueries({ queryKey: ['renewals'] }) },
    onError: (e: Error) => notify.error(e.message || L('Could not save', 'ماتحفظش')),
  })
  const saveSettings = useMutation({
    mutationFn: () => fetchApi('/api/renewals/settings', { method: 'PUT', body: JSON.stringify({ sessionsBefore: Number(before) }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['renewals'] }) },
    onError: (e: Error) => notify.error(e.message || L('Could not save', 'ماتحفظش')),
  })
  // F14 (owner 29/11): the finished month moves by itself (no answer = continuing)
  const saveAuto = useMutation({
    mutationFn: (autoAdvance: boolean) => fetchApi('/api/renewals/settings', { method: 'PUT', body: JSON.stringify({ autoAdvance }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['renewals'] }) },
    onError: (e: Error) => notify.error(e.message || L('Could not save', 'ماتحفظش')),
  })
  const logWhatsApp = (row: StudentRow) => {
    // Written to the student's contact log (fire and forget).
    fetchApi('/api/contact-logs', {
      method: 'POST',
      body: JSON.stringify({ studentId: row.studentId, guardianId: row.guardian?.id ?? null, channel: 'WHATSAPP', reason: 'RENEWAL', summary: 'Renewal reminder sent on WhatsApp.', auto: true }),
    }).catch(() => undefined)
  }

  const RN: Record<string, string> = { RN_WAITING: 'PENDING', RN_YES: 'YES', RN_NO: 'NO' }
  return (
    <PageFrame>
      <PageHeader
        icon={ICONS.renewal}
        title={L('Renewals', 'التجديدات')}
        help={`${L('Parents are asked “continuing next month?”', 'أولياء الأمور بيتسألوا «مكمّلين الشهر الجاي؟»')} ${data ? L(`${data.settings.sessionsBefore} session(s)`, arCount(data.settings.sessionsBefore, AR_NOUN.session)) : ''} ${L('before the last session. Their answers appear here and in “Advance cycle”.', 'قبل آخر حصة. ردودهم بتظهر هنا وفي «ترحيل الشهر».')}`}
        more={[...(canSettings ? [{ label: showSettings ? L('Hide settings', 'اخفي الإعدادات') : L('Settings', 'الإعدادات'), onClick: () => setShowSettings((v) => !v) }] : []), { label: L('Groups', 'الجروبات'), href: '/dashboard/groups' }]}
      />
      <ScreenNumbers screen="renewals" pick={(n) => RN[n.key] ? { active: f.answer === RN[n.key], onClick: () => setF({ answer: f.answer === RN[n.key] ? '' : RN[n.key] }) } : undefined} />
      <AttentionLine screen="renewals" />
      {showSettings && (
      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3" data-testid="renewal-settings">
        {canSettings && data && (
          <div className="flex items-end gap-2">
            <div className="space-y-1">
              <Label className="text-xs">{L('Ask how many sessions before the end', 'اسأل قبل النهاية بكام حصة')}</Label>
              <Input className="h-8 w-24" type="number" min={0} max={20} placeholder={String(data.settings.sessionsBefore)} value={before} onChange={(e) => setBefore(e.target.value)} />
            </div>
            <Button size="sm" variant="outline" className="h-8" disabled={before === '' || saveSettings.isPending} onClick={() => saveSettings.mutate()}>{L('Save', 'حفظ')}</Button>
          </div>
        )}
        {canSettings && data && (
          <label className="flex max-w-md items-start gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
            <input type="checkbox" className="mt-0.5" checked={data.settings.autoAdvance !== false} disabled={saveAuto.isPending} onChange={(e) => saveAuto.mutate(e.target.checked)} />
            <span><b className="block text-sm text-slate-900">{L('Move finished months by themselves', 'النقل للشهر الجاي أوتوماتيك')}</b>{L('Every morning a group whose month ended moves to the next month with everyone who did not answer «not continuing». The last month of a level stays manual.', 'كل صبح الجروب اللي شهره خلص بيتنقل للشهر الجاي بكل اللي مارّدوش «مش مكمّلين». آخر شهر في المستوى بيفضل يدوي.')}</span>
          </label>
        )}
      </div>
      )}

      {isLoading && <PageSkeleton variant="list" rows={6} title={false} />}
      <ApiErrorView error={error} />

      {data && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{L('Why students stopped (last 90 days)', 'الطلاب وقفوا ليه (آخر 90 يوم)')}</CardTitle>
            <CardDescription>{data.churn.total} {L('answer(s) “not continuing”.', 'رد «مش مكمّل».')}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2 text-sm">
            {Object.keys(REASONS).map((k) => (
              <span key={k} className="rounded-lg border border-slate-200 px-3 py-1.5">{REASONS[k]}: <strong>{data.churn.reasons[k] ?? 0}</strong></span>
            ))}
          </CardContent>
        </Card>
      )}

      {data && data.groups.length > 0 && (
        <FilterBar
          search={{ value: f.q, onChange: (q) => setF({ q }), placeholder: L('Search student or group…', 'ابحث بالطالب أو الجروب…') }}
          quick={[
            { key: 'PENDING', tone: 'amber', active: f.answer === 'PENDING', onClick: () => setF({ answer: f.answer === 'PENDING' ? '' : 'PENDING' }), label: L('No answer yet', 'لسه مردّش'), count: everyStudent.filter((x) => x.status === 'PENDING').length },
            { key: 'YES', tone: 'green', active: f.answer === 'YES', onClick: () => setF({ answer: f.answer === 'YES' ? '' : 'YES' }), label: L('Continuing', 'مكمّل'), count: everyStudent.filter((x) => x.status === 'YES').length },
            { key: 'NO', active: f.answer === 'NO', onClick: () => setF({ answer: f.answer === 'NO' ? '' : 'NO' }), label: L('Not continuing', 'مش مكمّل'), count: everyStudent.filter((x) => x.status === 'NO').length },
          ]}
          fields={[
            ...(new Set(allGroups.map((g) => g.campus)).size > 1 ? [{ key: 'campus', label: L('Branch', 'الفرع'), value: f.campus, onChange: (campus: string) => setF({ campus }), options: opts(allGroups.map((g) => g.campus)) }] : []),
            { key: 'course', label: L('Course', 'الكورس'), value: f.course, onChange: (course) => setF({ course }), options: opts(allGroups.map((g) => g.course)) },
          ]}
          active={[f.answer, f.campus, f.course].filter(Boolean).length}
          onReset={() => resetF()}
        />
      )}
      {data && data.groups.length > 0 && shownGroups.length === 0 && <p className="py-8 text-center text-sm text-slate-400">{L('Nothing matches these filters.', 'مفيش حاجة بالفلاتر دي.')}</p>}
      {data && data.groups.length === 0 && <p className="text-sm text-slate-500">{L('No group is close to its last session yet.', 'مفيش جروب قرّب من آخر حصة لسه.')}</p>}
      {shownGroups.map((g) => (
        <Card key={g.id}>
          <CardHeader className="pb-2">
            <CardTitle className="flex flex-wrap items-center gap-2 text-sm">
              <Link href={`/dashboard/groups?group=${g.id}`} className="hover:underline">{g.label}</Link>
              <span className="font-normal text-slate-500">{g.course} · {g.level} · {g.campus}</span>
              <span className="ml-auto flex gap-1.5 text-xs font-normal">
                <span className={`rounded-full border px-2 py-0.5 ${STATUS_STYLE.YES}`}>{g.counts.yes} {L('continuing', 'مكمّل')}</span>
                <span className={`rounded-full border px-2 py-0.5 ${STATUS_STYLE.NO}`}>{g.counts.no} {L('not', 'مش مكمّل')}</span>
                <span className={`rounded-full border px-2 py-0.5 ${STATUS_STYLE.PENDING}`}>{g.counts.pending} {L('no answer', 'مردّش')}</span>
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-sm">
            {g.students.map((s) => (
              <div key={s.requestId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-1.5">
                <span>
                  <Link href={`/dashboard/students/${s.studentId}`} className="font-medium text-slate-800 hover:underline">{s.name}</Link>
                  <span className={`ml-2 rounded-full border px-2 py-0.5 text-[11px] ${STATUS_STYLE[s.status]}`}>
                    {s.status === 'YES' ? L('Continuing', 'مكمّل') : s.status === 'NO' ? `${L('Not continuing', 'مش مكمّل')}${s.reason ? ` · ${REASONS[s.reason] ?? s.reason}` : ''}` : L('No answer yet', 'لسه مردّش')}
                  </span>
                  {s.respondedVia && <span className="ml-1 text-[11px] text-slate-400">({s.respondedVia === 'PARENT' ? L('parent, portal', 'ولي الأمر من البوابة') : L('staff', 'الموظف')})</span>}
                  {s.earlyDiscount && <span className="ml-1 text-[11px] text-emerald-700">{L('· early discount', '· خصم تجديد بدري')}</span>}
                  {s.reasonNote && <span className="block text-xs text-slate-500">{s.reasonNote}</span>}
                </span>
                <span className="flex gap-1.5">
                  {s.guardian && s.status === 'PENDING' && (
                    <a href={wa(s.guardian.phone, `Hello ${s.guardian.name}, ${s.firstName}'s month in ${g.label} at TechNova ends soon. Is ${s.firstName} continuing next month? You can also answer in the parent portal.`)} target="_blank" rel="noreferrer" onClick={() => logWhatsApp(s)}>
                      <Button size="sm" variant="outline" className="h-7 text-xs">WhatsApp</Button>
                    </a>
                  )}
                  {canUpdate && (
                    <>
                      <Button size="sm" variant="outline" className="h-7 text-xs text-emerald-700" onClick={() => setAnswer({ row: s, value: 'YES' })}>{L('Continuing', 'مكمّل')}</Button>
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setAnswer({ row: s, value: 'NO' })}>{L('Not continuing', 'مش مكمّل')}</Button>
                    </>
                  )}
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}

      <Dialog open={!!answer} onOpenChange={(o) => { if (!o) setAnswer(null) }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{answer?.value === 'YES' ? L('Continuing next month', 'مكمّل الشهر الجاي') : L('Not continuing', 'مش مكمّل')}</DialogTitle>
            <DialogDescription>{answer?.row.name} — {L('the parent’s answer (by phone or in person).', 'رد ولي الأمر (بالتليفون أو في الفرع).')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            {answer?.value === 'NO' && (
              <div className="space-y-1">
                <Label>{L('Why?', 'ليه؟')}</Label>
                <Select value={reason} onValueChange={setReason}>
                  <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.keys(REASONS).map((k) => <SelectItem key={k} value={k}>{REASONS[k]}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1">
              <Label>{L('Note (optional)', 'ملاحظة (اختياري)')}</Label>
              <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setAnswer(null)}>{L('Cancel', 'إلغاء')}</Button>
              <Button disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'حفظ')}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </PageFrame>
  )
}
