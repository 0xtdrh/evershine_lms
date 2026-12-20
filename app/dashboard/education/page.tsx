'use client'

/**
 * 10-ب (owner 28/11 + 4/12) — education statistics: excellent / normal / needs support (score from attendance, homework, quizzes
 * and the instructor's rating), who needs support and why, comparisons (groups; branches and instructors for managers only),
 * levels finished and pass %, settings (weights — 0 = not counted — and limits).
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { useUrlTab } from '@/hooks/use-url-tab'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type Tier = 'EXCELLENT' | 'NORMAL' | 'SUPPORT' | 'NEW'
interface Summary { EXCELLENT: number; NORMAL: number; SUPPORT: number; NEW: number; measured: number; pctExcellent: number | null; pctNormal: number | null; pctSupport: number | null }
interface Row { id: string; name: string; students: number; avg: number | null; pctExcellent: number | null; pctSupport: number | null }
interface Student { studentId: string; name: string; reg: string; group: string; campus: string; teacher: string; tier: Tier; score: number | null; why: string[]; parts: { attendance: number | null; homework: number | null; quiz: number | null; rating: number | null } }
interface Settings { weights: { attendance: number; homework: number; quiz: number; rating: number }; excellentFrom: number; supportBelow: number; attendanceFloor: number; minParts: number; windowDays: number }
interface Data { settings: Settings; windowDays: number; summary: Summary; before: Summary; students: Student[]; byGroup: Row[]; byCampus: Row[]; byTeacher: Row[]; byPartner?: Row[]; finished: { levelsDecided: number; passedPct: number | null; certificates: number }; canSettings: boolean; canExport: boolean }

const TIER: Record<Tier, [string, string, string]> = {
  EXCELLENT: ['Excellent', 'متميز', 'bg-emerald-50 text-emerald-800 border-emerald-200'],
  NORMAL: ['Normal', 'عادي', 'bg-slate-50 text-slate-700 border-slate-200'],
  SUPPORT: ['Needs support', 'محتاج دعم', 'bg-rose-50 text-rose-800 border-rose-200'],
  NEW: ['Not enough data yet', 'لسه بيانات قليلة', 'bg-sky-50 text-sky-800 border-sky-200'],
}
const WHY: Record<string, [string, string]> = { ATTENDANCE: ['absences', 'الغياب'], HOMEWORK: ['homework', 'الواجبات'], QUIZ: ['quizzes', 'الكويزات'] }
const v = (n: number | null) => (n === null ? '—' : `${n}%`)

// owner 4/12 — student rankings, for the TEAM only (students / parents never see a ranking)
const KINDS: [string, string, string, string][] = [
  ['TOP', 'Top students', 'الأشطر', ''], ['SUPPORT', 'Need the most help', 'محتاجين مساعدة أكتر', ''], ['IMPROVED', 'Most improved', 'الأكثر تحسنًا', '+'],
  ['COMEBACK', 'Came back strong', 'رجعوا أقوى', '+'], ['STAR', 'Star of the month (per branch)', 'نجم الشهر (لكل فرع)', '+'],
  ['ATTENDANCE', 'Attendance', 'الحضور', '%'], ['HOMEWORK', 'Homework', 'الواجبات', '%'], ['QUIZ', 'Quizzes', 'الكويزات', '%'], ['RATING', 'Instructor rating', 'تقييم المدرب', '%'],
  ['STREAK', 'Longest streak', 'أطول حضور متواصل', '🔥'], ['STAMPS', 'Most stamps', 'أكتر أختام', '🏅'],
]
interface Ranked { studentId: string; name: string; group: string; campus: string; score: number | null; before: number | null; value: number; place: number }
interface RankData { kind: string; days: number; list: Ranked[]; stars: string[]; canExport: boolean; canApprove: boolean }

function RankingsTab() {
  const qc = useQueryClient()
  const [kind, setKind] = useState('TOP')
  const [age, setAge] = useState<[string, string]>(['', ''])
  const qs = `kind=${kind}&limit=20${age[0] ? `&ageFrom=${age[0]}` : ''}${age[1] ? `&ageTo=${age[1]}` : ''}`
  const { data, isLoading } = useQuery({ queryKey: ['education-rank', qs], queryFn: () => fetchApi<RankData>(`/api/education/rankings?${qs}`) })
  const star = useMutation({
    mutationFn: (studentId: string) => fetchApi('/api/education/rankings/star', { method: 'POST', body: JSON.stringify({ studentId }) }),
    onSuccess: () => { notify.success(L('Approved: stamp + appreciation certificate', 'اتعتمد: ختم + شهادة تقدير')); qc.invalidateQueries({ queryKey: ['education-rank'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const k = KINDS.find((x) => x[0] === kind)!
  const show = (n: number) => (k[3] === '%' ? `${n}%` : k[3] === '+' ? `+${n}` : k[3] ? `${n} ${k[3]}` : `${n}`)
  return (
    <div className="space-y-2">
      <p className="rounded-xl bg-amber-50 p-2 text-xs text-amber-800">{L('For the team only — students and parents never see a ranking.', 'للفريق بس — الطلاب وأولياء الأمور عمرهم ما بيشوفوا ترتيب.')}</p>
      <div className="flex gap-1 overflow-x-auto pb-1">
        {KINDS.map(([key, en, ar]) => <button key={key} type="button" onClick={() => setKind(key)} className={`min-h-9 whitespace-nowrap rounded-full border px-3 text-xs ${kind === key ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-600'}`}>{L(en, ar)}</button>)}
      </div>
      <div className="flex items-center gap-2 text-xs text-slate-600">
        {L('Age', 'السن')}
        <Input inputMode="numeric" className="h-9 w-16" placeholder={L('from', 'من')} value={age[0]} onChange={(e) => setAge([e.target.value.replace(/\D/g, ''), age[1]])} />
        <Input inputMode="numeric" className="h-9 w-16" placeholder={L('to', 'لـ')} value={age[1]} onChange={(e) => setAge([age[0], e.target.value.replace(/\D/g, '')])} />
        {data?.canExport && <a href={`/api/education/rankings?${qs}&format=xlsx`} className="ms-auto text-indigo-600 underline">{L('Excel', 'إكسل')}</a>}
      </div>
      {kind === 'STAR' && <p className="text-xs text-slate-500">{L('The most improved student of each branch (at least 5 points). A manager approves → passport stamp + appreciation certificate.', 'أكتر طالب اتحسّن في كل فرع (5 درجات على الأقل). المدير يعتمد ← ختم في الباسبور + شهادة تقدير.')}</p>}
      {isLoading && <PageSkeleton variant="list" rows={4} />}
      {data && !data.list.length && <p className="py-8 text-center text-sm text-slate-500">{L('Nobody in this ranking yet.', 'مفيش حد في الترتيب ده لسه.')}</p>}
      {data?.list.map((x) => (
        <div key={x.studentId} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${x.place <= 3 && kind !== 'SUPPORT' ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{x.place}</span>
          <Link href={`/dashboard/students/${x.studentId}`} className="min-w-0 flex-1">
            <p className="truncate font-semibold text-slate-900">{x.name}</p>
            <p className="truncate text-xs text-slate-500">{x.group} · {x.campus}{x.before !== null && x.score !== null ? ` · ${x.before} → ${x.score}` : ''}</p>
          </Link>
          <span className="shrink-0 font-bold text-indigo-700">{show(x.value)}</span>
          {kind === 'STAR' && (data.stars.includes(x.studentId)
            ? <span className="shrink-0 rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800">⭐ {L('Approved', 'اتعتمد')}</span>
            : data.canApprove && <Button size="sm" disabled={star.isPending} onClick={() => star.mutate(x.studentId)}>{L('Approve', 'اعتمد')}</Button>)}
        </div>
      ))}
    </div>
  )
}

function Card({ tier, n, pct, before }: { tier: Tier; n: number; pct: number | null; before: number | null }) {
  const t = TIER[tier]
  const ch = pct !== null && before !== null ? pct - before : null
  return (
    <div className={`rounded-2xl border p-3 ${t[2]}`}>
      <p className="text-xs font-semibold">{L(t[0], t[1])}</p>
      <p className="mt-1 text-2xl font-black">{n}</p>
      <p className="text-xs">{pct !== null ? `${pct}%` : ''}{ch ? ` · ${ch > 0 ? '▲' : '▼'} ${Math.abs(ch)}` : ''}</p>
    </div>
  )
}

function Table({ rows, title, mark }: { rows: Row[]; title: string; mark?: string }) {
  if (!rows.length) return null
  return (
    <section className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
      <h2 className="text-sm font-bold text-slate-900">{title}</h2>
      {rows.map((r) => (
        <div key={r.id} className={`flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 last:border-0 ${r.id === mark ? '-mx-1.5 rounded-lg border-0 bg-indigo-50 px-1.5 font-semibold text-indigo-900' : ''}`}>
          <span className="min-w-0 flex-1 truncate">{r.name} <span className="text-xs text-slate-400">({r.students})</span></span>
          <span className="text-xs text-slate-600">{L('avg', 'المتوسط')} <b>{r.avg ?? '—'}</b> · <span className="text-emerald-700">{v(r.pctExcellent)}</span> · <span className="text-rose-700">{v(r.pctSupport)}</span></span>
        </div>
      ))}
    </section>
  )
}

function SettingsTab({ s }: { s: Settings }) {
  const qc = useQueryClient()
  const [f, setF] = useState(s)
  const save = useMutation({ mutationFn: () => fetchApi('/api/education/settings', { method: 'PUT', body: JSON.stringify(f) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['education'] }) }, onError: (e: Error) => notify.error(e.message) })
  const num = (label: string, val: number, set: (n: number) => void) => (
    <label className="flex items-center justify-between gap-3 text-sm"><span>{label}</span><Input type="number" className="h-10 w-24" value={val} onChange={(e) => set(Number(e.target.value))} /></label>
  )
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3">
      <p className="text-sm font-semibold">{L('Weights (0 = not counted)', 'الأوزان (صفر = مايتحسبش)')}</p>
      {num(L('Attendance', 'الحضور'), f.weights.attendance, (n) => setF({ ...f, weights: { ...f.weights, attendance: n } }))}
      {num(L('Homework', 'الواجبات'), f.weights.homework, (n) => setF({ ...f, weights: { ...f.weights, homework: n } }))}
      {num(L('Quizzes', 'الكويزات'), f.weights.quiz, (n) => setF({ ...f, weights: { ...f.weights, quiz: n } }))}
      {num(L('Instructor rating', 'تقييم المدرب'), f.weights.rating, (n) => setF({ ...f, weights: { ...f.weights, rating: n } }))}
      <p className="pt-2 text-sm font-semibold">{L('Limits', 'الحدود')}</p>
      {num(L('Excellent from', 'متميز من'), f.excellentFrom, (n) => setF({ ...f, excellentFrom: n }))}
      {num(L('Needs support below', 'محتاج دعم أقل من'), f.supportBelow, (n) => setF({ ...f, supportBelow: n }))}
      {num(L('Always needs support when attendance is below (%)', 'دايمًا محتاج دعم لو الحضور أقل من (%)'), f.attendanceFloor, (n) => setF({ ...f, attendanceFloor: n }))}
      {num(L('Parts needed for a score', 'كام جزء لازم يبقى موجود'), f.minParts, (n) => setF({ ...f, minParts: n }))}
      {num(L('Look back (days)', 'آخر كام يوم'), f.windowDays, (n) => setF({ ...f, windowDays: n }))}
      <Button onClick={() => save.mutate()} disabled={save.isPending}>{L('Save', 'حفظ')}</Button>
    </div>
  )
}

export default function EducationStatsPage() {
  const { can } = useMyPermissions()
  useI18n()
  const [tab, setTab] = useUrlTab()
  // S1128: one partner (or our own branch) at a time; the list of partners comes from the first answer
  const [partnerId, setPartnerId] = useState('')
  const [partners, setPartners] = useState<Row[]>([])
  const { data, isLoading, error } = useQuery({ queryKey: ['education', partnerId], queryFn: () => fetchApi<Data>(`/api/education${partnerId ? `?partnerId=${partnerId}` : ''}`) })
  useEffect(() => { if (!partnerId && data?.byPartner) setPartners(data.byPartner) }, [data, partnerId])
  if (isLoading) return <PageSkeleton variant="list" rows={5} />
  if (error || !data) return <p className="p-4 text-sm text-rose-600">{(error as Error)?.message ?? L('Could not load', 'مقدرناش نحمّل')}</p>
  const tabs: [string, string][] = [['overview', L('Overview', 'الصورة كلها')], ['support', L('Needs support', 'محتاجين دعم')], ['all', L('All students', 'كل الطلاب')], ['rank', L('Rankings', 'ترتيب الطلاب')]]
  if (data.canSettings) tabs.push(['settings', L('Settings', 'الإعدادات')])
  const t = tabs.some((x) => x[0] === tab) ? tab! : 'overview'
  const s = data.summary, b = data.before
  const list = t === 'support' ? data.students.filter((x) => x.tier === 'SUPPORT') : data.students
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-3 sm:p-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{L('Education statistics', 'إحصائيات التعليم')}</h1>
        <p className="text-sm text-slate-500">{L(`Last ${data.windowDays} days, compared with the ${data.windowDays} days before.`, `آخر ${arCount(data.windowDays, AR_NOUN.day)}، مقارنة بالـ ${arCount(data.windowDays, AR_NOUN.day)} اللي قبلهم.`)}</p>
      </div>
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {tabs.map(([k, label]) => <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-3 text-sm ${t === k ? 'bg-white text-slate-900 shadow' : 'text-slate-500'}`}>{label}{k === 'support' ? ` (${s.SUPPORT})` : ''}</button>)}
      </div>
      {t === 'overview' && (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Card tier="EXCELLENT" n={s.EXCELLENT} pct={s.pctExcellent} before={b.pctExcellent} />
            <Card tier="NORMAL" n={s.NORMAL} pct={s.pctNormal} before={b.pctNormal} />
            <Card tier="SUPPORT" n={s.SUPPORT} pct={s.pctSupport} before={b.pctSupport} />
            <Card tier="NEW" n={s.NEW} pct={null} before={null} />
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            <div className="rounded-xl bg-slate-50 p-2"><p className="text-xl font-bold">{data.finished.levelsDecided}</p><p className="text-xs text-slate-500">{L('level results', 'نتايج مستوى')}</p></div>
            <div className="rounded-xl bg-slate-50 p-2"><p className="text-xl font-bold">{v(data.finished.passedPct)}</p><p className="text-xs text-slate-500">{L('passed', 'نجحوا')}</p></div>
            <div className="rounded-xl bg-slate-50 p-2"><p className="text-xl font-bold">{data.finished.certificates}</p><p className="text-xs text-slate-500">{L('certificates', 'شهادات')}</p></div>
          </div>
          <Table rows={data.byGroup} title={L('Groups (average · excellent · needs support)', 'الجروبات (المتوسط · متميز · محتاج دعم)')} />
          {partners.length > 1 && (
            <label className="flex items-center gap-2 text-sm">{L('Partner', 'الشريك')}
              <select className="rounded-lg border px-2 py-1 text-sm" value={partnerId} onChange={(e) => setPartnerId(e.target.value)}>
                <option value="">{L('All', 'الكل')}</option>
                {partners.map((p) => <option key={p.id} value={p.id}>{p.id === 'OWN' ? L('Our own branch', 'فرعنا') : p.name}</option>)}
              </select>
            </label>
          )}
          {!partnerId && (data.byPartner?.length ?? 0) > 1 && <Table mark="OWN" rows={[...(data.byPartner ?? [])].sort((a, b) => Number(b.id === 'OWN') - Number(a.id === 'OWN')).map((r) => r.id === 'OWN' ? { ...r, name: L('Our own branch', 'فرعنا') } : r)} /* S1337: our branch first, marked */ title={L('Partners against our own branch', 'الشركاء مقارنة بفرعنا')} />}
          <Table rows={data.byCampus} title={L('Branches', 'الفروع')} />
          <Table rows={data.byTeacher} title={L('Instructors', 'المدربين')} />
          {(can('learning_followup', 'approve') || can('curriculum', 'update')) && <p className="text-xs text-slate-500">{L('Hardest lessons and where students stop:', 'أصعب الدروس والطلاب بيقفوا فين:')} <Link href="/dashboard/learning-follow-up?tab=exits" className="text-indigo-600 underline">{L('Learning follow-up', 'متابعة التعلّم')}</Link></p>}
        </>
      )}
      {(t === 'support' || t === 'all') && (
        <div className="space-y-2">
          {!list.length && <p className="py-8 text-center text-sm text-slate-500">{t === 'support' ? L('Nobody needs support now. 🎉', 'مفيش حد محتاج دعم دلوقتي. 🎉') : L('No students.', 'مفيش طلاب.')}</p>}
          {list.slice(0, 300).map((x) => (
            <Link key={x.studentId} href={`/dashboard/students/${x.studentId}`} className="block rounded-2xl border border-slate-200 bg-white p-3 text-sm hover:border-indigo-300">
              <div className="flex items-center justify-between gap-2"><span className="font-semibold text-slate-900">{x.name}</span><span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TIER[x.tier][2]}`}>{L(TIER[x.tier][0], TIER[x.tier][1])}{x.score !== null ? ` · ${x.score}` : ''}</span></div>
              <p className="mt-1 text-xs text-slate-500">{x.group} · {x.campus} · {x.teacher}</p>
              <p className="mt-1 text-xs text-slate-600">{L('Attendance', 'الحضور')} {v(x.parts.attendance)} · {L('Homework', 'الواجبات')} {v(x.parts.homework)} · {L('Quizzes', 'الكويزات')} {v(x.parts.quiz)} · {L('Rating', 'التقييم')} {v(x.parts.rating)}</p>
              {x.why.length > 0 && <p className="mt-1 text-xs font-semibold text-rose-700">{L('Because of', 'بسبب')}: {x.why.map((w) => L(WHY[w]?.[0] ?? w, WHY[w]?.[1] ?? w)).join('، ')}</p>}
            </Link>
          ))}
        </div>
      )}
      {t === 'rank' && <RankingsTab />}
      {t === 'settings' && <SettingsTab s={data.settings} />}
    </div>
  )
}
