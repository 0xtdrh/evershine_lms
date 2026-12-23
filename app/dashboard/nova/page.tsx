'use client'

/**
 * G1 «نوفا» (S2025–S2030, docs/design-G1.md): one settings place for the gamification — points per source (on, XP, coins, day
 * cap), ranks, instructor limits, what parents see, young children, a dated multiplier, 3 ready presets, layers (company /
 * branch / group, with dates), preview «as a child», change log with «put back», the points log with «void».
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { AccessDenied } from '@/components/AccessDenied'
import { ask } from '@/components/ui/confirm-dialog'
import { StoreAdmin } from '@/components/nova/StoreAdmin'
import { ChallengesTab, RaceTab } from '@/components/nova/ChallengesAdmin'
import { DEFAULT_SOURCES, PRESETS, SOURCES, type NovaSettings, type Source } from '@/lib/nova/rules'

type Layer = { id: string; scope: string; scopeId: string; data: Partial<NovaSettings>; fromDate: string | null; toDate: string | null; updatedAt: string }
type Log = { id: string; scope: string; scopeId: string; createdAt: string }
type Point = { id: string; studentId: string; source: string; xp: number; coins: number; day: string; voidedAt: string | null; reason: string | null; childName?: string; byName?: string | null }
type Badge = { id: string; key: string; nameAr: string; nameEn: string; icon: string; kind: string; target: number; isActive: boolean }
type Data = { on: boolean; layers: Layer[]; log: Log[]; badges: Badge[]; points: Point[]; company: NovaSettings; canEdit: boolean }

const SRC_AR: Record<Source, [string, string]> = {
  ATTENDANCE: ['Attendance', 'الحضور'], HOMEWORK_SUBMIT: ['Homework handed in', 'تسليم الواجب'], HOMEWORK_GRADE: ['Homework grade', 'درجة الواجب'],
  QUIZ: ['Quiz', 'الكويز'], LESSON_DONE: ['Lesson finished', 'خلّص الدرس'], VIDEO: ['Interactive video', 'الفيديو التفاعلي'],
  STAR: ['Star of the session', 'نجم الحصة'], HELPER: ['Helped a friend', 'ساعد زميله'], PROJECT: ['Great project', 'مشروع مميز'],
  EVENT: ['Event', 'فعالية'], CONTEST: ['Contest', 'مسابقة'], DAILY: ['Nova Daily', 'Nova Daily'], CHALLENGE: ['Challenge', 'تحدي'], MANUAL: ['By hand', 'بإيده'],
}
const SCOPE_AR: Record<string, [string, string]> = { COMPANY: ['Company', 'الشركة'], CAMPUS: ['Branch', 'الفرع'], TRACK: ['Track', 'المسار'], GROUP: ['Group', 'الجروب'], STUDENT: ['Child', 'الطفل'] }
const input = 'h-9 w-full rounded-lg border border-slate-200 px-2 text-sm disabled:bg-slate-50'

export default function NovaPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const [urlTab, setTab] = useUrlTab()
  const rawTab = urlTab ?? 'points'
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['nova'], queryFn: () => fetchApi<Data>('/api/nova'), enabled: ready && can('gamification', 'read') })
  const [v, setV] = useState<NovaSettings | null>(null)
  const [scope, setScope] = useState<{ scope: string; scopeId: string; fromDate: string; toDate: string }>({ scope: 'COMPANY', scopeId: 'ALL', fromDate: '', toDate: '' })
  useEffect(() => { if (data && !v) setV(data.company) }, [data, v])
  const save = useMutation({
    mutationFn: () => fetchApi('/api/nova', { method: 'PUT', body: JSON.stringify({ scope: scope.scope, scopeId: scope.scopeId, data: v, fromDate: scope.fromDate || null, toDate: scope.toDate || null }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); void qc.invalidateQueries({ queryKey: ['nova'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const act = useMutation({
    mutationFn: (b: object) => fetchApi('/api/nova', { method: 'POST', body: JSON.stringify(b) }),
    onSuccess: () => { notify.success(L('Done', 'تم')); setV(null); void qc.invalidateQueries({ queryKey: ['nova'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const [pxp, setPxp] = useState(600)
  const preview = useQuery({ queryKey: ['nova-preview', pxp, JSON.stringify(v)], queryFn: () => fetchApi<{ rank: { nameAr: string; nameEn: string; color: string }; next: { nameAr: string; nameEn: string } | null; progress: number; left: number; stars: number; legend: boolean }>('/api/nova', { method: 'POST', body: JSON.stringify({ act: 'preview', data: v, xp: pxp }) }), enabled: !!v && rawTab === 'preview' })

  // S2136 (23/12): the points log is fresh when its tab opens, and every 30 s while it stays open
  useEffect(() => { if (rawTab !== 'ledger') return; void qc.invalidateQueries({ queryKey: ['nova'] }); const t = setInterval(() => void qc.invalidateQueries({ queryKey: ['nova'] }), 30_000); return () => clearInterval(t) }, [rawTab, qc])
  if (ready && !can('gamification', 'read')) return <AccessDenied title={L('Nova', 'نوفا')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  const edit = !!data?.canEdit
  // S2081 (22/12): whoever cannot change the settings (an instructor) sees only the tabs he works in, not the settings tabs
  const WORK_TABS = ['challenges', 'race', 'store', 'ledger']
  const tab = data && !edit && !WORK_TABS.includes(rawTab) ? 'challenges' : rawTab
  const TABS: [string, string, string][] = [['points', 'Points', 'النقط'], ['ranks', 'Ranks', 'الرتب'], ['more', 'Instructor & family', 'المدرب والعيلة'], ['preview', 'Preview as a child', 'شوف كأنك طفل'], ['challenges', 'Challenges', 'التحديات'], ['race', 'Groups race', 'سباق الجروبات'], ['store', 'Store & seasons', 'المتجر والمواسم'], ['badges', 'Badges', 'الشارات'], ['layers', 'Layers & log', 'الطبقات والسجل'], ['ledger', 'Points log', 'سجل النقط']]
  const src = (k: Source) => ({ on: v?.sources[k]?.on ?? true, xp: v?.sources[k]?.xp ?? DEFAULT_SOURCES[k].xp, coins: v?.sources[k]?.coins ?? DEFAULT_SOURCES[k].coins, dayCap: v?.sources[k]?.dayCap ?? DEFAULT_SOURCES[k].dayCap, weekCap: v?.sources[k]?.weekCap ?? 0 })
  const setSrc = (k: Source, p: Partial<ReturnType<typeof src>>) => v && setV({ ...v, sources: { ...v.sources, [k]: { ...src(k), ...p } } })
  const preset = (f: number) => v && setV({ ...v, sources: Object.fromEntries(SOURCES.map((k) => [k, { ...src(k), xp: Math.round(DEFAULT_SOURCES[k].xp * f), coins: Math.round(DEFAULT_SOURCES[k].coins * f) }])) as NovaSettings['sources'] })

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-3 sm:p-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">✨ {L('Nova — points, ranks and badges', 'نوفا — النقط والرتب والشارات')}</h1>
        <p className="text-sm text-slate-500">{L('Learning as a game: points come by themselves from attendance, homework and quizzes. No ranking between children.', 'التعليم كأنه لعبة: النقط بتيجي لوحدها من الحضور والواجبات والكويزات. مفيش ترتيب بين الأطفال.')}</p>
      </div>
      {data && !data.on && (
        <div data-testid="nova-off" className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {L('Nova is switched off: no points are counted and no card shows. Switch the «Gamification» module on in ', 'نوفا مقفولة: مفيش نقط بتتحسب ولا كارت بيظهر. شغّل موديول «التحفيز» من ')}
          <Link href="/dashboard/admin/platform" className="font-bold underline">{L('Modules', 'الموديولات')}</Link>.
        </div>
      )}
      <div className="flex gap-2 overflow-x-auto" role="tablist">
        {TABS.filter(([k]) => edit || !data || WORK_TABS.includes(k)).map(([k, en, ar]) => <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={`nova-tab-${k}`} onClick={() => setTab(k)} className={`min-h-10 shrink-0 rounded-full border px-3 text-sm ${tab === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{L(en, ar)}</button>)}
      </div>
      {v && tab === 'points' && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          {edit && <div className="flex flex-wrap gap-2 text-sm"><span className="self-center text-slate-500">{L('Ready presets:', 'إعدادات جاهزة:')}</span>
            {([['CALM', 'Calm', 'هادي'], ['MEDIUM', 'Medium', 'متوسط'], ['LIVELY', 'Lively', 'حماسي']] as const).map(([k, en, ar]) => <button key={k} type="button" onClick={() => preset(PRESETS[k])} data-testid={`nova-preset-${k}`} className="rounded-full border px-3 py-1">{L(en, ar)}</button>)}</div>}
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-xs text-slate-500"><th className="text-start">{L('Source', 'المصدر')}</th><th>{L('On', 'شغّال')}</th><th>XP</th><th>{L('Coins', 'عملات')}</th><th>{L('Day cap', 'سقف اليوم')}</th></tr></thead>
            <tbody>{SOURCES.filter((k) => k !== 'MANUAL').map((k) => { const r = src(k); return (
              <tr key={k} className="border-t"><td className="py-1.5">{L(SRC_AR[k][0], SRC_AR[k][1])}</td>
                <td className="text-center"><input type="checkbox" disabled={!edit} checked={r.on} onChange={(e) => setSrc(k, { on: e.target.checked })} /></td>
                <td><input type="number" min={0} disabled={!edit} value={r.xp} onChange={(e) => setSrc(k, { xp: Number(e.target.value) })} className={input} data-testid={`nova-xp-${k}`} /></td>
                <td><input type="number" min={0} disabled={!edit} value={r.coins} onChange={(e) => setSrc(k, { coins: Number(e.target.value) })} className={input} /></td>
                <td><input type="number" min={0} disabled={!edit} value={r.dayCap} onChange={(e) => setSrc(k, { dayCap: Number(e.target.value) })} className={input} /></td></tr>) })}</tbody></table></div>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-sm">{L('Multiplier ×', 'مضاعف ×')}<input type="number" min={1} max={5} step={0.5} disabled={!edit} value={v.multiplier.factor} onChange={(e) => setV({ ...v, multiplier: { ...v.multiplier, factor: Number(e.target.value) } })} className={input} /></label>
            <label className="text-sm">{L('from', 'من')}<input type="date" disabled={!edit} value={v.multiplier.from} onChange={(e) => setV({ ...v, multiplier: { ...v.multiplier, from: e.target.value } })} className={input} /></label>
            <label className="text-sm">{L('to', 'لحد')}<input type="date" disabled={!edit} value={v.multiplier.to} onChange={(e) => setV({ ...v, multiplier: { ...v.multiplier, to: e.target.value } })} className={input} /></label>
          </div>
          <label className="block text-sm">{L('Coins a day at most', 'أقصى عملات في اليوم')}<input type="number" min={0} disabled={!edit} value={v.coinsDayCap} onChange={(e) => setV({ ...v, coinsDayCap: Number(e.target.value) })} className={input} /></label>
        </section>
      )}
      {v && tab === 'ranks' && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          {v.ranks.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_6rem_3rem] gap-2">
              <input disabled={!edit} value={r.nameAr} onChange={(e) => setV({ ...v, ranks: v.ranks.map((x, j) => j === i ? { ...x, nameAr: e.target.value } : x) })} className={input} />
              <input disabled={!edit} value={r.nameEn} dir="ltr" onChange={(e) => setV({ ...v, ranks: v.ranks.map((x, j) => j === i ? { ...x, nameEn: e.target.value } : x) })} className={input} />
              <input type="number" min={0} disabled={!edit || i === 0} value={r.from} onChange={(e) => setV({ ...v, ranks: v.ranks.map((x, j) => j === i ? { ...x, from: Number(e.target.value) } : x) })} className={input} />
              <input type="color" disabled={!edit} value={r.color} onChange={(e) => setV({ ...v, ranks: v.ranks.map((x, j) => j === i ? { ...x, color: e.target.value } : x) })} className="h-9 w-full rounded-lg border" />
              <input disabled={!edit} value={r.cheerAr} placeholder={L('Cheer line (Arabic)', 'جملة الاحتفال')} onChange={(e) => setV({ ...v, ranks: v.ranks.map((x, j) => j === i ? { ...x, cheerAr: e.target.value } : x) })} className={`${input} col-span-4`} />
            </div>
          ))}
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-sm">{L('After the last rank: a star every (XP)', 'بعد آخر رتبة: نجمة كل (نقطة)')}<input type="number" min={100} disabled={!edit} value={v.starEvery} onChange={(e) => setV({ ...v, starEvery: Number(e.target.value) })} className={input} /></label>
            <label className="text-sm">{L('«Nova legend» from (stars)', '«أسطورة نوفا» من (نجمة)')}<input type="number" min={1} disabled={!edit} value={v.legendStars} onChange={(e) => setV({ ...v, legendStars: Number(e.target.value) })} className={input} /></label>
          </div>
        </section>
      )}
      {v && tab === 'more' && (
        <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
          <label className="text-sm">{L('Stars of the session (per session)', 'نجم الحصة (في الحصة)')}<input type="number" min={0} max={5} disabled={!edit} value={v.teacher.starsPerSession} onChange={(e) => setV({ ...v, teacher: { ...v.teacher, starsPerSession: Number(e.target.value) } })} className={input} data-testid="nova-stars-per-session" /></label>
          <label className="text-sm">{L('«Helped a friend» per child a week', '«ساعد زميله» للطفل في الأسبوع')}<input type="number" min={0} disabled={!edit} value={v.teacher.helpersPerWeek} onChange={(e) => setV({ ...v, teacher: { ...v.teacher, helpersPerWeek: Number(e.target.value) } })} className={input} /></label>
          <label className="text-sm">{L('Young child (pictures, no numbers) up to age', 'طفل صغير (صور من غير أرقام) لحد سن')}<input type="number" min={3} max={12} disabled={!edit} value={v.youngUpTo} onChange={(e) => setV({ ...v, youngUpTo: Number(e.target.value) })} className={input} /></label>
          <fieldset className="text-sm"><legend>{L('The parent sees', 'ولي الأمر يشوف')}</legend>
            {(['points', 'rank', 'badges'] as const).map((k) => <label key={k} className="me-3 inline-flex items-center gap-1"><input type="checkbox" disabled={!edit} checked={v.parentSees[k]} onChange={(e) => setV({ ...v, parentSees: { ...v.parentSees, [k]: e.target.checked } })} />{k === 'points' ? L('points', 'النقط') : k === 'rank' ? L('rank', 'الرتبة') : L('badges', 'الشارات')}</label>)}
          </fieldset>
          <label className="inline-flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" disabled={!edit} checked={v.off} onChange={(e) => setV({ ...v, off: e.target.checked })} />{L('Switched off for this layer (e.g. one group or one child)', 'مقفولة للطبقة دي (مثلًا جروب أو طفل معيّن)')}</label>
        </section>
      )}
      {v && tab === 'preview' && preview.data && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="nova-preview">
          <label className="block text-sm">{L('A child with this many points', 'طفل عنده النقط دي')}: <b dir="ltr">{pxp}</b><input type="range" min={0} max={20000} step={50} value={pxp} onChange={(e) => setPxp(Number(e.target.value))} className="w-full" /></label>
          <p className="text-lg font-extrabold" style={{ color: preview.data.rank.color }}>{L(preview.data.rank.nameEn, preview.data.rank.nameAr)} {'⭐'.repeat(Math.min(preview.data.stars, 5))} {preview.data.legend && L('· legend', '· أسطورة')}</p>
          <div className="h-3 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-indigo-500" style={{ width: `${preview.data.progress}%` }} /></div>
          <p className="text-xs text-slate-500">{preview.data.next ? L(`${preview.data.left} points to «${preview.data.next.nameEn}»`, `فاضله ${preview.data.left} نقطة على «${preview.data.next.nameAr}»`) : L(`${preview.data.left} to the next star`, `فاضله ${preview.data.left} على النجمة الجاية`)}</p>
          <p className="text-xs text-slate-400">{L('This uses the settings on screen — nothing is saved.', 'ده بالإعدادات اللي على الشاشة — مفيش حاجة اتحفظت.')}</p>
        </section>
      )}
      {tab === 'challenges' && <ChallengesTab />}
      {tab === 'race' && <RaceTab />}
      {tab === 'store' && <StoreAdmin />}
      {data && tab === 'badges' && (
        <ul className="grid gap-2 sm:grid-cols-2">{data.badges.map((b) => <li key={b.id} className="flex items-center gap-2 rounded-xl border bg-white p-3 text-sm"><span className="text-2xl">{b.icon}</span><span className="flex-1"><b>{L(b.nameEn, b.nameAr)}</b><br /><span className="text-xs text-slate-500">{b.kind} ≥ {b.target}</span></span></li>)}</ul>
      )}
      {data && tab === 'layers' && (
        <section className="space-y-3">
          <ul className="divide-y rounded-2xl border bg-white text-sm">{data.layers.map((l) => <li key={l.id} className="p-3"><b>{L(SCOPE_AR[l.scope]?.[0] ?? l.scope, SCOPE_AR[l.scope]?.[1] ?? l.scope)}</b> {l.scope !== 'COMPANY' && <span className="text-xs text-slate-400" dir="ltr">{l.scopeId}</span>}{(l.fromDate || l.toDate) && <span className="ms-2 rounded-full bg-sky-100 px-2 text-xs text-sky-800" dir="ltr">{l.fromDate ?? '…'} → {l.toDate ?? '…'}</span>}</li>)}
            {!data.layers.length && <li className="p-4 text-center text-slate-500">{L('Only the defaults so far', 'لسه الإعدادات الافتراضية بس')}</li>}</ul>
          <h3 className="text-sm font-bold">{L('Changes', 'التغييرات')}</h3>
          <ul className="divide-y rounded-2xl border bg-white text-sm">{data.log.map((l) => <li key={l.id} className="flex items-center gap-2 p-3"><span className="flex-1">{L(SCOPE_AR[l.scope]?.[0] ?? l.scope, SCOPE_AR[l.scope]?.[1] ?? l.scope)} · {new Date(l.createdAt).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo' })}</span>
            {edit && <button type="button" data-testid="nova-restore" onClick={async () => { if (await ask(L('Put the settings back as they were before this change?', 'ترجّع الإعدادات زي ما كانت قبل التغيير ده؟'))) act.mutate({ act: 'restore', logId: l.id }) }} className="rounded-lg border px-2 py-1 text-xs">{L('Put back', 'رجّع')}</button>}</li>)}</ul>
        </section>
      )}
      {data && tab === 'ledger' && (
        <ul className="divide-y rounded-2xl border bg-white text-sm">{data.points.map((p) => <li key={p.id} className={`flex items-center gap-2 p-3 ${p.voidedAt ? 'line-through opacity-50' : ''}`}><span className="flex-1">{L(SRC_AR[p.source as Source]?.[0] ?? p.source, SRC_AR[p.source as Source]?.[1] ?? p.source)} · <span dir="ltr">+{p.xp} XP · {p.day}</span>{p.childName ? <b className="block text-slate-800">{p.childName}</b> : null}{p.byName ? <span className="block text-xs text-slate-500">{L('by', 'من')} {p.byName}</span> : p.reason ? <span className="block text-xs text-slate-500">{p.reason}</span> : null}</span>
          <Link href={`/dashboard/students/${p.studentId}`} className="text-xs text-indigo-700 underline">{L('Child', 'الطفل')}</Link>
          {edit && !p.voidedAt && <button type="button" data-testid="nova-void" onClick={async () => { if (await ask(L('Cancel this point? (it is kept in the log, crossed out)', 'تلغي النقطة دي؟ (بتفضل في السجل متشطّبة)'))) act.mutate({ act: 'void', pointId: p.id }) }} className="rounded-lg border px-2 py-1 text-xs">{L('Void', 'الغي')}</button>}</li>)}
          {!data.points.length && <li className="p-4 text-center text-slate-500">{L('No points yet', 'لسه مفيش نقط')}</li>}</ul>
      )}
      {edit && v && ['points', 'ranks', 'more'].includes(tab) && (
        <div className="sticky bottom-20 flex flex-wrap items-end gap-2 rounded-2xl border bg-white p-3 shadow-sm md:bottom-2">
          <label className="text-xs">{L('Save for', 'احفظ لـ')}<select value={scope.scope} onChange={(e) => setScope({ ...scope, scope: e.target.value, scopeId: e.target.value === 'COMPANY' ? 'ALL' : '' })} className={input}>{['COMPANY', 'CAMPUS', 'GROUP'].map((s) => <option key={s} value={s}>{L(SCOPE_AR[s][0], SCOPE_AR[s][1])}</option>)}</select></label>
          {scope.scope !== 'COMPANY' && <label className="text-xs">{L('id', 'الكود')}<input value={scope.scopeId} onChange={(e) => setScope({ ...scope, scopeId: e.target.value.trim() })} className={input} dir="ltr" /></label>}
          <label className="text-xs">{L('from (optional)', 'من (اختياري)')}<input type="date" value={scope.fromDate} onChange={(e) => setScope({ ...scope, fromDate: e.target.value })} className={input} /></label>
          <label className="text-xs">{L('to', 'لحد')}<input type="date" value={scope.toDate} onChange={(e) => setScope({ ...scope, toDate: e.target.value })} className={input} /></label>
          <button type="button" disabled={save.isPending || !scope.scopeId} onClick={() => save.mutate()} data-testid="nova-save" className="h-9 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>
        </div>
      )}
    </div>
  )
}
