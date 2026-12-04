'use client'

/**
 * 6-7-ب: the first-session guarantee — families' answers (happy / need a change / not happy), refunds to decide, the report,
 * and the settings (company switch, per branch / course / group, «decided by staff», window, where the money goes). RBAC guarantee.
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { AccessDenied } from '@/components/AccessDenied'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { ask } from '@/components/ui/confirm-dialog'
import type { GuaranteeSettings } from '@/lib/guarantee/rules'

type Row = { id: string; answer: string; wish: string | null; note: string | null; refundTo: string | null; status: string; createdAt: string; student: { firstName: string; lastName: string; registrationNumber: string | null } | null; group: string | null }
type Data = { report: { total: number; happy: number; change: number; unhappy: number; refunded: number; unhappyPct: number }; rows: Row[] }
const ANS: Record<string, [string, string, string]> = { HAPPY: ['Happy', 'مبسوطين', '😊'], CHANGE: ['Need a change', 'محتاجين تغيير', '🙂'], UNHAPPY: ['Not happy', 'مش مبسوطين', '😕'] }
const ST: Record<string, [string, string]> = { DONE: ['Done', 'خلص'], PENDING: ['Waiting for you', 'مستني قرارك'], REFUNDED: ['Refunded', 'اترجعت الفلوس'], REJECTED: ['Refused', 'اترفض'] }
const WISH: Record<string, [string, string]> = { TIME: ['the time', 'المعاد'], GROUP: ['the group', 'الجروب'], LEVEL: ['the level', 'المستوى'], OTHER: ['other', 'حاجة تانية'] }
const inp = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'

export default function GuaranteePage() {
  useI18n()
  const qc = useQueryClient()
  const { can, ready } = useMyPermissions()
  const [tab, setTab] = useUrlTab()
  const { data, isLoading } = useQuery({ queryKey: ['guarantee'], queryFn: () => fetchApi<Data>('/api/guarantee'), enabled: ready && can('guarantee', 'read') && tab !== 'settings' && tab !== 'first-week' })
  const decide = useMutation({
    mutationFn: (v: { id: string; approve: boolean }) => fetchApi(`/api/guarantee/${v.id}`, { method: 'POST', body: JSON.stringify({ approve: v.approve }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['guarantee'] }); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (ready && !can('guarantee', 'read')) return <AccessDenied title={L('First-session guarantee', 'ضمان أول حصة')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{L('First-session guarantee', 'ضمان أول حصة')}</h1>
        <p className="text-sm text-slate-500">{L('After the first session the family answers: happy / need a change / not happy (money back).', 'بعد أول حصة العيلة بترد: مبسوطين / محتاجين تغيير / مش مبسوطين (الفلوس ترجع).')}</p>
      </div>
      <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
        {[['', L('Answers', 'الردود')], ['first-week', L('First week', 'أول أسبوع')], ...(can('guarantee', 'update') ? [['settings', L('Settings', 'الإعدادات')]] : [])].map(([k, t]) => <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-10 flex-1 rounded-lg ${(tab ?? '') === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{t}</button>)}
      </div>
      {tab === 'first-week' ? <FirstWeek canEdit={can('guarantee', 'update')} /> : tab === 'settings' && can('guarantee', 'update') ? <Settings /> : isLoading || !data ? <PageSkeleton variant="list" rows={4} title={false} /> : (
        <>
          <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
            {[[L('Answers', 'ردود'), data.report.total], ['😊', data.report.happy], ['🙂', data.report.change], ['😕', data.report.unhappy], [L('Not happy %', 'نسبة مش مبسوطين'), `${data.report.unhappyPct}%`]].map(([k, v], i) => <div key={i} className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{k}</p><p className="text-lg font-bold">{v}</p></div>)}
          </div>
          {!data.rows.length ? <p className="py-10 text-center text-sm text-slate-400">{L('No answers yet.', 'لسه مفيش ردود.')}</p> : (
            <div className="tn-stagger grid gap-2">
              {data.rows.map((r) => (
                <div key={r.id} className={`space-y-2 rounded-2xl border bg-white p-3 shadow-sm ${r.status === 'PENDING' ? 'border-amber-300' : 'border-slate-200'}`}>
                  <p className="flex flex-wrap items-center gap-2"><b className="text-slate-900">{r.student ? `${r.student.firstName} ${r.student.lastName}` : '—'}</b><span className="text-xs text-slate-500">{r.group}</span><span className="ms-auto rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold">{ANS[r.answer]?.[2]} {L(ANS[r.answer]?.[0] ?? r.answer, ANS[r.answer]?.[1] ?? r.answer)}</span></p>
                  <p className="text-sm text-slate-600">{r.wish ? `${L('Change:', 'تغيير:')} ${L(WISH[r.wish]?.[0] ?? r.wish, WISH[r.wish]?.[1] ?? r.wish)} · ` : ''}{r.refundTo ? `${r.refundTo === 'CASH' ? L('cash', 'كاش') : L('to the wallet', 'للمحفظة')} · ` : ''}{L(ST[r.status]?.[0] ?? r.status, ST[r.status]?.[1] ?? r.status)}</p>
                  {r.note && <p className="whitespace-pre-line text-sm text-slate-700">{r.note}</p>}
                  {r.status === 'PENDING' && can('guarantee', 'approve') && (
                    <div className="flex gap-2">
                      <button type="button" disabled={decide.isPending} onClick={async () => { if (await ask(L('Give the money back and take the child out of the group?', 'ترجّع الفلوس وتطلّع الطفل من الجروب؟'), { yes: L('Refund', 'رجّع الفلوس') })) decide.mutate({ id: r.id, approve: true }) }} className="min-h-11 flex-1 rounded-xl bg-emerald-600 text-sm font-semibold text-white">{L('Refund', 'رجّع الفلوس')}</button>
                      <button type="button" disabled={decide.isPending} onClick={() => decide.mutate({ id: r.id, approve: false })} className="min-h-11 flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700">{L('Refuse', 'ارفض')}</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}

function Settings() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['guarantee-settings'], queryFn: () => fetchApi<GuaranteeSettings>('/api/guarantee/settings') })
  const { data: places } = useQuery({ queryKey: ['crm-options'], queryFn: () => fetchApi<{ campuses: { id: string; name: string }[] }>('/api/crm/options'), retry: false })
  const { data: groups } = useQuery({ queryKey: ['groups-min'], queryFn: () => fetchApi<{ id: string; className: string }[] | { data: { id: string; className: string }[] }>('/api/groups?status=ACTIVE&limit=300').catch(() => []), retry: false })
  const { data: courses } = useQuery({ queryKey: ['courses-min'], queryFn: () => fetchApi<{ id: string; name: string }[]>('/api/academic-subjects').catch(() => []), retry: false })
  const groupList = Array.isArray(groups) ? groups : (groups as { data?: { id: string; className: string }[] } | undefined)?.data ?? []
  const [s, setS] = useState<GuaranteeSettings | null>(null)
  useEffect(() => { if (data) setS(data) }, [data])
  const save = useMutation({
    mutationFn: () => fetchApi<GuaranteeSettings>('/api/guarantee/settings', { method: 'PUT', body: JSON.stringify(s) }),
    onSuccess: (x) => { qc.setQueryData(['guarantee-settings'], x); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!s) return <PageSkeleton variant="list" rows={3} title={false} />
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <label className="flex items-center gap-3 text-sm font-semibold text-slate-800"><input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} />{L('The guarantee is ON for the whole company', 'الضمان شغال للشركة كلها')}</label>
        <label className="flex items-center gap-3 text-sm font-semibold text-slate-800"><input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={s.staffDecides} onChange={(e) => setS({ ...s, staffDecides: e.target.checked })} />{L('Decided by staff (the family asks, a manager approves the refund)', 'بإيد الموظف (العيلة تطلب، والمدير يوافق على الاسترداد)')}</label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Hours to answer after the first session', 'ساعات الرد بعد أول حصة')}<input type="number" min={1} max={720} className={inp} value={s.windowHours} onChange={(e) => setS({ ...s, windowHours: Number(e.target.value) })} /></label>
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('The money goes back', 'الفلوس بترجع')}
            <select className={inp} value={s.refundTo} onChange={(e) => setS({ ...s, refundTo: e.target.value as GuaranteeSettings['refundTo'] })}><option value="CHOICE">{L('The family chooses', 'العيلة تختار')}</option><option value="WALLET">{L('To the wallet', 'للمحفظة')}</option><option value="CASH">{L('Cash', 'كاش')}</option></select>
          </label>
        </div>
      </section>
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-bold text-slate-900">{L('Exceptions (the most specific wins: group > course > branch > company)', 'استثناءات (الأدق بيكسب: جروب > كورس > فرع > الشركة)')}</h2>
        {s.rules.map((r, i) => (
          <div key={i} className="grid grid-cols-[7rem_1fr_auto_auto] items-center gap-2">
            <select aria-label={L('For', 'لـ')} className={inp} value={r.scope} onChange={(e) => setS({ ...s, rules: s.rules.map((x, j) => (j === i ? { ...x, scope: e.target.value as 'CAMPUS', id: '' } : x)) })}><option value="CAMPUS">{L('Branch', 'فرع')}</option><option value="GROUP">{L('Group', 'جروب')}</option><option value="COURSE">{L('Course', 'كورس')}</option></select>
            {r.scope === 'CAMPUS' ? <select aria-label={L('Branch', 'الفرع')} className={inp} value={r.id} onChange={(e) => setS({ ...s, rules: s.rules.map((x, j) => (j === i ? { ...x, id: e.target.value } : x)) })}><option value="">—</option>{places?.campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              : r.scope === 'GROUP' ? <select aria-label={L('Group', 'الجروب')} className={inp} value={r.id} onChange={(e) => setS({ ...s, rules: s.rules.map((x, j) => (j === i ? { ...x, id: e.target.value } : x)) })}><option value="">—</option>{groupList.map((g) => <option key={g.id} value={g.id}>{g.className}</option>)}</select>
                : <select aria-label={L('Course', 'الكورس')} className={inp} value={r.id} onChange={(e) => setS({ ...s, rules: s.rules.map((x, j) => (j === i ? { ...x, id: e.target.value } : x)) })}><option value="">—</option>{(courses ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
            <label className="flex items-center gap-1 text-xs font-semibold"><input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={r.enabled} onChange={(e) => setS({ ...s, rules: s.rules.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x)) })} />{L('On', 'شغال')}</label>
            <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => setS({ ...s, rules: s.rules.filter((_, j) => j !== i) })} className="p-2 text-slate-400"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        <button type="button" onClick={() => setS({ ...s, rules: [...s.rules, { scope: 'CAMPUS', id: '', enabled: !s.enabled }] })} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 text-sm font-semibold text-slate-600"><Plus className="h-4 w-4" />{L('Add an exception', 'ضيف استثناء')}</button>
      </section>
      <button type="button" disabled={save.isPending || s.rules.some((r) => !r.id)} onClick={() => save.mutate()} className="min-h-12 w-full rounded-xl bg-indigo-600 font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>
    </div>
  )
}

/** Owner 5/12 — new families of the last 30 days: welcome, «how was it?», the day-7 summary, and the switches. */
type FwRow = { id: string; name: string; group: string; welcomedAt: string | null; askedAt: string | null; answer: string | null; answerNote: string | null; summaryAt: string | null }
type FwSettings = { enabled: boolean; welcome: boolean; ask: boolean; summary: boolean; summaryDay: number }
const FW: Record<string, [string, string, string]> = { HAPPY: ['Happy', 'مبسوطين', '😊'], TALK: ['Want to talk', 'عايزين يتكلموا', '💬'], UNHAPPY: ['Not happy', 'مش مبسوطين', '😕'] }
function FirstWeek({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['first-week'], queryFn: () => fetchApi<{ settings: FwSettings; report: { families: number; asked: number; answered: number; happy: number; talk: number; unhappy: number; answerPct: number }; rows: FwRow[] }>('/api/first-week') })
  const save = useMutation({
    mutationFn: (b: Partial<FwSettings>) => fetchApi('/api/first-week', { method: 'PUT', body: JSON.stringify(b) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['first-week'] }); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading || !data) return <PageSkeleton variant="list" rows={4} title={false} />
  const s = data.settings
  const sw: [keyof FwSettings, string][] = [['enabled', L('First week on', 'أول أسبوع شغال')], ['welcome', L('Welcome message', 'رسالة الترحيب')], ['ask', L('«How was it?» (when the guarantee is off)', '«كانت إزاي؟» (لما الضمان مقفول)')], ['summary', L('Week summary', 'ملخص الأسبوع')]]
  return (
    <div className="space-y-3" data-testid="first-week-tab">
      <p className="text-sm text-slate-500">{L('A child in their first group ever: welcome + first session date, then «how was it?» the day after the first session, then a short summary after a week. «Want to talk» / «not happy» tell the front desk at once.', 'طفل في أول جروب ليه: ترحيب + معاد أول حصة، وبعد أول حصة بيوم «كانت إزاي؟»، وبعد أسبوع ملخص قصير. «عايزين نتكلم» / «مش مبسوطين» بتوصل للاستقبال على طول.')}</p>
      <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-5">
        {[[L('New families', 'عائلات جديدة'), data.report.families], [L('Answered', 'ردّوا'), `${data.report.answered}/${data.report.asked}`], ['😊', data.report.happy], ['💬', data.report.talk], ['😕', data.report.unhappy]].map(([k, v], i) => <div key={i} className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{k}</p><p className="text-lg font-bold">{v}</p></div>)}
      </div>
      {canEdit && (
        <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          {sw.map(([k, t]) => <label key={k} className="flex min-h-10 items-center gap-2 rounded-xl bg-slate-50 px-3"><input type="checkbox" checked={!!s[k]} disabled={save.isPending} onChange={(e) => save.mutate({ [k]: e.target.checked })} />{t}</label>)}
          <label className="flex min-h-10 items-center gap-2 rounded-xl bg-slate-50 px-3">{L('Summary after (days)', 'الملخص بعد (يوم)')}<input type="number" min={3} max={14} className="w-16 rounded border border-slate-200 px-2" defaultValue={s.summaryDay} onBlur={(e) => { const n = Number(e.target.value); if (n >= 3 && n <= 14 && n !== s.summaryDay) save.mutate({ summaryDay: n }) }} /></label>
        </div>
      )}
      {!data.rows.length ? <p className="py-10 text-center text-sm text-slate-400">{L('No new families in the last 30 days.', 'مفيش عائلات جديدة آخر 30 يوم.')}</p> : (
        <div className="grid gap-2">
          {data.rows.map((r) => (
            <div key={r.id} className={`rounded-2xl border bg-white p-3 text-sm shadow-sm ${r.answer && r.answer !== 'HAPPY' ? 'border-amber-300' : 'border-slate-200'}`}>
              <p className="flex flex-wrap items-center gap-2"><b className="text-slate-900">{r.name}</b><span className="text-xs text-slate-500">{r.group}</span>{r.answer && <span className="ms-auto rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold">{FW[r.answer]?.[2]} {L(FW[r.answer]?.[0] ?? r.answer, FW[r.answer]?.[1] ?? r.answer)}</span>}</p>
              <p className="mt-1 text-xs text-slate-500">{[r.welcomedAt && L('welcomed', 'اترحّب بيهم'), r.askedAt && L('asked', 'اتسألوا'), r.summaryAt && L('summary sent', 'الملخص اتبعت')].filter(Boolean).join(' · ') || L('waiting for the first step', 'مستني أول خطوة')}</p>
              {r.answerNote && <p className="mt-1 whitespace-pre-line text-slate-700">{r.answerNote}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
