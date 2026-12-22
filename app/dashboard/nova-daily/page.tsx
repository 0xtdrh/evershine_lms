'use client'

/**
 * N1 Nova Daily — for the curriculum team + the manager: the games library (make a game from a template without code, preview it
 * with the same player and «another copy», draft → review → published, copy), and the Nova Daily settings.
 */
import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, dayName, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { AccessDenied } from '@/components/AccessDenied'
import { GamePlayer } from '@/components/daily/GamePlayer'
import { DailyGroupView } from '@/components/daily/DailyGroupView'
import { SalesAdmin } from '@/components/daily/SalesAdmin'
import { SKILLS, SKILL_NAMES, TEMPLATES, TEMPLATE_SKILL, type DailySettings, type Round, type Skill, type Template } from '@/lib/daily/rules'

type Game = { id: string; template: Template; titleAr: string; titleEn: string; data: Record<string, unknown>; skill: Skill; ageMin: number; ageMax: number; difficulty: number; status: string; reviewNote: string | null; plays30: number; pct30: number | null }
const T_NAMES: Record<Template, [string, string]> = { ORDER: ['Order the steps', 'رتّب الخطوات'], PATTERN: ['Pattern', 'النمط'], ODD_ONE: ['Spot the odd one', 'اكتشف الغلط'], MAZE: ['Maze', 'المتاهة'], MEMORY: ['Memory', 'الذاكرة'] }
const ST: Record<string, [string, string, string]> = { DRAFT: ['Draft', 'مسودة', 'bg-slate-100 text-slate-700'], REVIEW: ['In review', 'في المراجعة', 'bg-amber-100 text-amber-800'], PUBLISHED: ['Published', 'منشورة', 'bg-emerald-100 text-emerald-800'], ARCHIVED: ['Archived', 'متأرشفة', 'bg-slate-200 text-slate-500'] }
const input = 'h-10 w-full rounded-xl border border-slate-200 px-3 text-sm'
type Form = { id?: string; template: Template; titleAr: string; titleEn: string; skill: Skill; ageMin: number; ageMax: number; difficulty: number; text: string; mode: 'NUMBERS' | 'SYMBOLS'; walls: number; showSeconds: number }
const EMPTY: Form = { template: 'ORDER', titleAr: '', titleEn: '', skill: 'SEQUENCE', ageMin: 5, ageMax: 10, difficulty: 2, text: '', mode: 'SYMBOLS', walls: 0.25, showSeconds: 4 }

/** the simple fields → the template's JSON (no code for the team) */
function dataOf(f: Form): unknown {
  const lines = f.text.split('\n').map((l) => l.trim()).filter(Boolean)
  if (f.template === 'ORDER') return { steps: lines.map((l) => { const [ar, en] = l.split('|'); return { ar: ar.trim(), en: (en ?? '').trim() } }) }
  if (f.template === 'PATTERN') return f.mode === 'NUMBERS' ? { mode: 'NUMBERS' } : { mode: 'SYMBOLS', symbols: f.text.split(/\s+/).filter(Boolean) }
  if (f.template === 'ODD_ONE') return { sets: lines.map((l) => { const [items, odd, why] = l.split(';'); return { items: (items ?? '').split(',').map((x) => x.trim()).filter(Boolean), odd: (odd ?? '').trim(), why: { ar: (why ?? '').trim() || '—', en: '' } } }) }
  if (f.template === 'MAZE') return { walls: f.walls }
  return { symbols: f.text.split(/\s+/).filter(Boolean), showSeconds: f.showSeconds }
}
function formOf(g: Game): Form {
  const d = g.data as Record<string, never>
  const text = g.template === 'ORDER' ? (d.steps as { ar: string; en: string }[]).map((s) => `${s.ar}${s.en ? ` | ${s.en}` : ''}`).join('\n')
    : g.template === 'ODD_ONE' ? (d.sets as { items: string[]; odd: string; why: { ar: string } }[]).map((s) => `${s.items.join(', ')} ; ${s.odd} ; ${s.why.ar}`).join('\n')
    : ((d.symbols as string[] | undefined) ?? []).join(' ')
  return { id: g.id, template: g.template, titleAr: g.titleAr, titleEn: g.titleEn, skill: g.skill, ageMin: g.ageMin, ageMax: g.ageMax, difficulty: g.difficulty, text, mode: (d.mode as 'NUMBERS') ?? 'SYMBOLS', walls: (d.walls as number) ?? 0.25, showSeconds: (d.showSeconds as number) ?? 4 }
}
const HELP: Record<Template, [string, string]> = {
  ORDER: ['One step per line, in the RIGHT order: Arabic | English', 'خطوة في كل سطر بالترتيب الصح: عربي | English'],
  PATTERN: ['Symbols separated by spaces (e.g. 🔴 🔵 🟢)', 'رموز بينها مسافة (مثلًا 🔴 🔵 🟢)'],
  ODD_ONE: ['One question per line: items with commas ; the odd one ; why', 'سؤال في كل سطر: الاختيارات بفواصل ; اللي مش زيهم ; ليه'],
  MAZE: ['The maze is made by itself each day; choose how many walls', 'المتاهة بتتعمل لوحدها كل يوم؛ اختار كمية الحيطان'],
  MEMORY: ['Symbols separated by spaces; the child sees an order and repeats it', 'رموز بينها مسافة؛ الطفل يشوف ترتيب ويعيده'],
}

export default function NovaDailyAdmin() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const [urlTab, setTab] = useUrlTab()
  const tab = urlTab ?? 'games'
  const qc = useQueryClient()
  const [status, setStatus] = useState('')
  const games = useQuery({ queryKey: ['daily-games', status], queryFn: () => fetchApi<{ games: Game[] }>(`/api/daily/games${status ? `?status=${status}` : ''}`), enabled: ready && can('nova_daily', 'read') })
  const set = useQuery({ queryKey: ['daily-settings'], queryFn: () => fetchApi<{ on: boolean; settings: DailySettings; canEdit: boolean }>('/api/daily/settings'), enabled: ready && can('nova_daily', 'read') })
  const [f, setF] = useState<Form | null>(null)
  const [seed, setSeed] = useState(1)
  const [preview, setPreview] = useState<{ round: Round; key: { answer: unknown }; result?: { correct: boolean; score: number; max: number } | null } | null>(null)
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['daily-games'] }) }
  const save = useMutation({
    mutationFn: (x: Form) => { const body = JSON.stringify({ template: x.template, titleAr: x.titleAr, titleEn: x.titleEn, skill: x.skill, ageMin: x.ageMin, ageMax: x.ageMax, difficulty: x.difficulty, data: dataOf(x) }); return x.id ? fetchApi(`/api/daily/games/${x.id}`, { method: 'PATCH', body }) : fetchApi('/api/daily/games', { method: 'POST', body }) },
    onSuccess: () => { notify.success(L('Saved as a draft', 'اتحفظت مسودة')); setF(null); setPreview(null); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const move = useMutation({
    mutationFn: (v: { id: string; status?: string; copy?: boolean }) => v.copy ? fetchApi(`/api/daily/games/${v.id}`, { method: 'POST' }) : fetchApi(`/api/daily/games/${v.id}`, { method: 'PATCH', body: JSON.stringify({ status: v.status }) }),
    onSuccess: () => { notify.success(L('Done', 'تم')); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const doPreview = async (x: Form, s: number, answer?: unknown) => {
    try { setPreview(await fetchApi('/api/daily/preview', { method: 'POST', body: JSON.stringify({ template: x.template, data: dataOf(x), difficulty: x.difficulty, seed: `p${s}`, ...(answer !== undefined ? { answer } : {}) }) })) }
    catch (e) { notify.error((e as Error).message) }
  }
  const [sv, setSv] = useState<DailySettings | null>(null)
  const s = sv ?? set.data?.settings ?? null
  const saveSet = useMutation({ mutationFn: () => fetchApi('/api/daily/settings', { method: 'PUT', body: JSON.stringify(s) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setSv(null); void qc.invalidateQueries({ queryKey: ['daily-settings'] }) }, onError: (e: Error) => notify.error(e.message) })
  const counts = useMemo(() => Object.fromEntries(Object.keys(ST).map((k) => [k, (games.data?.games ?? []).filter((g) => g.status === k).length])), [games.data])

  if (ready && !can('nova_daily', 'read')) return <AccessDenied title={L('Nova Daily', 'Nova Daily')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-3 sm:p-4">
      <div><h1 className="text-xl font-bold">🧠 Nova Daily — {L('brain gym', 'جيم المخ')}</h1>
        <p className="text-sm text-slate-500">{L('A short game a day for each child, from the library below. Graded on the server; no ranking between children.', 'لعبة قصيرة كل يوم لكل طفل من المكتبة دي. التصحيح على السيرفر، ومفيش ترتيب بين الأطفال.')}</p></div>
      {set.data && !set.data.on && <div data-testid="daily-admin-off" className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{L('Nova Daily is switched off for the children. You can still build and review games. Switch it on in ', 'Nova Daily مقفول للأطفال. تقدر تعمل الألعاب وتراجعها عادي. شغّله من ')}<Link href="/dashboard/admin/platform" className="font-bold underline">{L('Modules', 'الموديولات')}</Link>.</div>}
      <div className="flex gap-2" role="tablist">{[['games', 'Games', 'الألعاب'], ['groups', 'My groups', 'جروباتي'], ['sales', 'Selling', 'البيع'], ['settings', 'Settings', 'الإعدادات']].map(([k, en, ar]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} data-testid={`daily-tab-${k}`} className={`min-h-10 rounded-full border px-4 text-sm ${tab === k ? 'bg-slate-900 text-white' : 'bg-white'}`}>{L(en, ar)}</button>)}</div>

      {tab === 'games' && !f && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {can('nova_daily', 'create') && <button type="button" onClick={() => { setF(EMPTY); setPreview(null) }} className="h-10 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white" data-testid="daily-new">+ {L('New game', 'لعبة جديدة')}</button>}
            {[['', 'All', 'الكل'], ...Object.entries(ST).map(([k, v]) => [k, v[0], v[1]])].map(([k, en, ar]) => <button key={k} type="button" onClick={() => setStatus(k)} className={`h-9 rounded-full border px-3 text-xs ${status === k ? 'bg-slate-900 text-white' : 'bg-white'}`}>{L(en, ar)}{k && !status ? ` (${counts[k] ?? 0})` : ''}</button>)}
          </div>
          <ul className="space-y-2">{(games.data?.games ?? []).map((g) => (
            <li key={g.id} className="rounded-2xl border bg-white p-3" data-testid="daily-row">
              <div className="flex flex-wrap items-center gap-2">
                <b className="flex-1">{L(g.titleEn || g.titleAr, g.titleAr)}</b>
                <span className={`rounded-full px-2 py-0.5 text-xs ${ST[g.status]?.[2]}`}>{L(ST[g.status]?.[0] ?? g.status, ST[g.status]?.[1] ?? g.status)}</span>
              </div>
              <p className="mt-1 text-xs text-slate-500">{L(T_NAMES[g.template][0], T_NAMES[g.template][1])} · {L(SKILL_NAMES[g.skill]?.[0] ?? g.skill, SKILL_NAMES[g.skill]?.[1] ?? g.skill)} · {L(`age ${g.ageMin}–${g.ageMax}`, `سن ${g.ageMin}–${g.ageMax}`)} · {L(`difficulty ${g.difficulty}`, `صعوبة ${g.difficulty}`)}{g.plays30 > 0 && ` · ${L(`${g.plays30} plays, ${g.pct30}% right (30 days)`, `${g.plays30} لعبة، ${g.pct30}% صح (30 يوم)`)}`}</p>
              {g.reviewNote && <p className="mt-1 text-xs text-amber-800">📝 {g.reviewNote}</p>}
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                {g.status === 'DRAFT' && can('nova_daily', 'create') && <><button type="button" onClick={() => { setF(formOf(g)); setPreview(null) }} className="rounded-lg border px-3 py-1.5">{L('Edit', 'تعديل')}</button><button type="button" onClick={() => move.mutate({ id: g.id, status: 'REVIEW' })} className="rounded-lg border px-3 py-1.5" data-testid="daily-to-review">{L('Send for review', 'ابعت للمراجعة')}</button></>}
                {g.status === 'REVIEW' && can('nova_daily', 'approve') && <><button type="button" onClick={() => move.mutate({ id: g.id, status: 'PUBLISHED' })} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-white" data-testid="daily-publish">{L('Publish', 'انشر')}</button><button type="button" onClick={() => move.mutate({ id: g.id, status: 'DRAFT' })} className="rounded-lg border px-3 py-1.5">{L('Back to draft', 'رجّعها مسودة')}</button></>}
                {g.status === 'PUBLISHED' && can('nova_daily', 'approve') && <button type="button" onClick={() => move.mutate({ id: g.id, status: 'ARCHIVED' })} className="rounded-lg border px-3 py-1.5">{L('Archive', 'أرشفة')}</button>}
                {can('nova_daily', 'create') && <button type="button" onClick={() => move.mutate({ id: g.id, copy: true })} className="rounded-lg border px-3 py-1.5">{L('Copy', 'نسخة')}</button>}
              </div>
            </li>))}
            {games.data && !games.data.games.length && <li className="rounded-2xl border bg-white p-6 text-center text-slate-500">{L('No games yet — make the first one from a template.', 'لسه مفيش ألعاب — اعمل أول واحدة من قالب.')}</li>}
          </ul>
        </section>
      )}

      {tab === 'games' && f && (
        <section className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border bg-white p-4">
            <label className="block text-sm">{L('Template', 'القالب')}<select value={f.template} disabled={!!f.id} onChange={(e) => { const t = e.target.value as Template; setF({ ...f, template: t, skill: TEMPLATE_SKILL[t], text: '' }); setPreview(null) }} className={input} data-testid="daily-template">{TEMPLATES.map((t) => <option key={t} value={t}>{L(T_NAMES[t][0], T_NAMES[t][1])}</option>)}</select></label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-sm">{L('Title (Arabic)', 'العنوان بالعربي')}<input value={f.titleAr} onChange={(e) => setF({ ...f, titleAr: e.target.value })} className={input} data-testid="daily-title" /></label>
              <label className="text-sm">{L('Title (English)', 'العنوان بالإنجليزي')}<input value={f.titleEn} dir="ltr" onChange={(e) => setF({ ...f, titleEn: e.target.value })} className={input} /></label>
            </div>
            {f.template === 'PATTERN' && <label className="block text-sm">{L('Kind', 'النوع')}<select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as 'NUMBERS' })} className={input}><option value="SYMBOLS">{L('Symbols', 'رموز')}</option><option value="NUMBERS">{L('Numbers (made by itself)', 'أرقام (بتتعمل لوحدها)')}</option></select></label>}
            {f.template === 'MAZE' ? <label className="block text-sm">{L('Walls', 'الحيطان')}: {Math.round(f.walls * 100)}%<input type="range" min={0} max={0.4} step={0.05} value={f.walls} onChange={(e) => setF({ ...f, walls: Number(e.target.value) })} className="w-full" /></label>
              : !(f.template === 'PATTERN' && f.mode === 'NUMBERS') && <label className="block text-sm">{L(HELP[f.template][0], HELP[f.template][1])}<textarea rows={6} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} className="w-full rounded-xl border border-slate-200 p-3 text-sm" data-testid="daily-text" /></label>}
            {f.template === 'MEMORY' && <label className="block text-sm">{L('Seconds to look', 'ثواني الشوفان')}<input type="number" min={2} max={15} value={f.showSeconds} onChange={(e) => setF({ ...f, showSeconds: Number(e.target.value) })} className={input} /></label>}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="col-span-2 text-sm">{L('Skill', 'المهارة')}<select value={f.skill} onChange={(e) => setF({ ...f, skill: e.target.value as Skill })} className={input}>{SKILLS.map((k) => <option key={k} value={k}>{L(SKILL_NAMES[k][0], SKILL_NAMES[k][1])}</option>)}</select></label>
              <label className="text-sm">{L('Age from', 'السن من')}<input type="number" min={4} max={18} value={f.ageMin} onChange={(e) => setF({ ...f, ageMin: Number(e.target.value) })} className={input} /></label>
              <label className="text-sm">{L('to', 'لحد')}<input type="number" min={4} max={18} value={f.ageMax} onChange={(e) => setF({ ...f, ageMax: Number(e.target.value) })} className={input} /></label>
            </div>
            <label className="block text-sm">{L('Difficulty', 'الصعوبة')}: {f.difficulty}<input type="range" min={1} max={5} value={f.difficulty} onChange={(e) => setF({ ...f, difficulty: Number(e.target.value) })} className="w-full" /></label>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => doPreview(f, seed)} className="h-10 rounded-xl border px-4 text-sm" data-testid="daily-preview">{L('Preview', 'معاينة')}</button>
              <button type="button" onClick={() => { setSeed(seed + 1); void doPreview(f, seed + 1) }} className="h-10 rounded-xl border px-4 text-sm">{L('Another copy', 'نسخة تانية')}</button>
              <button type="button" disabled={save.isPending || !f.titleAr.trim()} onClick={() => save.mutate(f)} className="h-10 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white disabled:opacity-50" data-testid="daily-save">{L('Save draft', 'احفظ مسودة')}</button>
              <button type="button" onClick={() => { setF(null); setPreview(null) }} className="h-10 rounded-xl px-4 text-sm text-slate-500">{L('Cancel', 'إلغاء')}</button>
            </div>
          </div>
          <div className="rounded-[2rem] border-8 border-slate-800 bg-slate-50 p-4" data-testid="daily-phone">
            {preview ? <>
              <GamePlayer key={JSON.stringify(preview.round)} round={preview.round} onAnswer={(a) => doPreview(f, seed, a)} />
              {preview.result && <p className={`mt-3 rounded-xl p-2 text-center text-sm font-bold ${preview.result.correct ? 'bg-emerald-100' : 'bg-rose-100'}`}>{preview.result.correct ? L('Right ✅', 'صح ✅') : L(`Wrong (${preview.result.score}/${preview.result.max})`, `غلط (${preview.result.score}/${preview.result.max})`)}</p>}
            </> : <p className="py-16 text-center text-sm text-slate-400">{L('Press «Preview» to try the game like a child', 'دوس «معاينة» وجرّب اللعبة كأنك طفل')}</p>}
          </div>
        </section>
      )}

      {tab === 'groups' && <DailyGroupView />}
      {tab === 'sales' && <SalesAdmin />}
      {tab === 'settings' && s && (
        <section className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2">
          <fieldset className="text-sm sm:col-span-2"><legend className="font-semibold">{L('Who plays', 'مين يلعب')}</legend>
            <label className="me-4 inline-flex items-center gap-1"><input type="checkbox" disabled={!set.data?.canEdit} checked={s.whoPlays.enrolled} onChange={(e) => setSv({ ...s, whoPlays: { ...s.whoPlays, enrolled: e.target.checked } })} />{L('Children in a group', 'الأطفال المشتركين في جروب')}</label>
            <label className="inline-flex items-center gap-1"><input type="checkbox" disabled={!set.data?.canEdit} checked={s.whoPlays.family} onChange={(e) => setSv({ ...s, whoPlays: { ...s.whoPlays, family: e.target.checked } })} />{L('Any child with a family account', 'أي طفل عنده حساب عيلة')}</label>
          </fieldset>
          <label className="text-sm">{L('Extra games after the game of the day', 'ألعاب زيادة بعد لعبة اليوم')}<input type="number" min={0} max={5} disabled={!set.data?.canEdit} value={s.extraGames} onChange={(e) => setSv({ ...s, extraGames: Number(e.target.value) })} className={input} data-testid="daily-extra" /></label>
          <label className="text-sm">{L('Grace days a week (the streak is kept)', 'أيام سماح في الأسبوع (العدّاد مايقعش)')}<input type="number" min={0} max={3} disabled={!set.data?.canEdit} value={s.graceDaysPerWeek} onChange={(e) => setSv({ ...s, graceDaysPerWeek: Number(e.target.value) })} className={input} /></label>
          <label className="text-sm">{L('Fewer seconds than this = not counted', 'أقل من الثواني دي = مايتحسبش')}<input type="number" min={0} max={60} disabled={!set.data?.canEdit} value={s.minSeconds} onChange={(e) => setSv({ ...s, minSeconds: Number(e.target.value) })} className={input} /></label>
          <label className="text-sm">{L('Nova points for a right game', 'نقط نوفا للعبة الصح')}<input type="number" min={0} max={200} disabled={!set.data?.canEdit} value={s.xpPerWin} onChange={(e) => setSv({ ...s, xpPerWin: Number(e.target.value) })} className={input} /></label>
          <fieldset className="text-sm sm:col-span-2"><legend className="font-semibold">{L('Days with a game (none ticked = every day; a day off never breaks the streak)', 'الأيام اللي فيها لعبة (مفيش علامة = كل يوم؛ يوم الإجازة مابيقطعش العدّاد)')}</legend>
            <div className="mt-1 flex flex-wrap gap-2">{[0, 1, 2, 3, 4, 5, 6].map((d) => <label key={d} className="inline-flex items-center gap-1 rounded-full border px-3 py-1"><input type="checkbox" disabled={!set.data?.canEdit} checked={s.days.includes(d)} onChange={(e) => setSv({ ...s, days: e.target.checked ? [...s.days, d].sort() : s.days.filter((x) => x !== d) })} data-testid={`daily-day-${d}`} />{dayName(d)}</label>)}</div>
          </fieldset>
          <label className="inline-flex items-center gap-2 text-sm"><input type="checkbox" disabled={!set.data?.canEdit} checked={s.remind.on} onChange={(e) => setSv({ ...s, remind: { ...s.remind, on: e.target.checked } })} data-testid="daily-remind" />{L('Remind a child with a streak who has not played yet', 'فكّر الطفل اللي عنده عدّاد ولسه ملعبش')}</label>
          <label className="text-sm">{L('Reminder hour (Cairo; quiet hours still apply)', 'ساعة التذكير (بتوقيت القاهرة؛ ساعات الهدوء سارية)')}<input type="number" min={8} max={21} disabled={!set.data?.canEdit || !s.remind.on} value={s.remind.hour} onChange={(e) => setSv({ ...s, remind: { ...s.remind, hour: Number(e.target.value) } })} className={input} /></label>
          <label className="inline-flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" disabled={!set.data?.canEdit} checked={s.monthlyReport} onChange={(e) => setSv({ ...s, monthlyReport: e.target.checked })} />{L('Send the monthly report to the families on the 1st', 'ابعت تقرير الشهر للأهالي يوم 1')}</label>
          {set.data?.canEdit && <button type="button" disabled={!sv || saveSet.isPending} onClick={() => saveSet.mutate()} className="h-10 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2" data-testid="daily-settings-save">{L('Save', 'احفظ')}</button>}
        </section>
      )}
    </div>
  )
}
