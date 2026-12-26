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
import { GameMaker } from '@/components/daily/maker/GameMaker'
import { GameRow, STATUS, type Game, type Move } from '@/components/daily/maker/GameRow'
import { EMPTY, textOf, type Form } from '@/components/daily/maker/form'
import { DailyGroupView } from '@/components/daily/DailyGroupView'
import { SalesAdmin } from '@/components/daily/SalesAdmin'
import type { DailySettings } from '@/lib/daily/rules'

const input = 'h-10 w-full rounded-xl border border-slate-200 px-3 text-sm'
const formOf = (g: Game): Form => {
  const d = g.data as { mode?: 'NUMBERS'; walls?: number; showSeconds?: number; arena?: unknown }
  return { ...EMPTY, id: g.id, template: g.template, titleAr: g.titleAr, titleEn: g.titleEn, skill: g.skill, ageMin: g.ageMin, ageMax: g.ageMax, difficulty: g.difficulty, text: textOf(g.template, g.data), mode: d.mode ?? 'SYMBOLS', walls: d.walls ?? 0.25, showSeconds: d.showSeconds ?? 4, arena: d.arena ?? null, imageId: g.imageId, voiceId: g.voiceId }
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
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['daily-games'] }) }
  const move = useMutation({
    mutationFn: (v: Move) => v.copy ? fetchApi(`/api/daily/games/${v.id}`, { method: 'POST' }) : fetchApi(`/api/daily/games/${v.id}`, { method: 'PATCH', body: JSON.stringify(v.reviewed ? { reviewed: true } : { status: v.status, groupId: v.groupId }) }),
    onSuccess: () => { notify.success(L('Done', 'تم')); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const [sv, setSv] = useState<DailySettings | null>(null)
  const s = sv ?? set.data?.settings ?? null
  const saveSet = useMutation({ mutationFn: () => fetchApi('/api/daily/settings', { method: 'PUT', body: JSON.stringify(s) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setSv(null); void qc.invalidateQueries({ queryKey: ['daily-settings'] }) }, onError: (e: Error) => notify.error(e.message) })
  // the ones that need a look come first (S1924)
  const list = useMemo(() => [...(games.data?.games ?? [])].sort((a, b) => Number(!!b.health.flag) - Number(!!a.health.flag) || Number(b.status === 'REVIEW') - Number(a.status === 'REVIEW')), [games.data])
  const flagged = list.filter((g) => g.health.flag).length
  const counts = useMemo(() => Object.fromEntries(Object.keys(STATUS).map((k) => [k, (games.data?.games ?? []).filter((g) => g.status === k).length])), [games.data])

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
            {can('nova_daily', 'create') && <button type="button" onClick={() => { setF(EMPTY) }} className="h-10 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white" data-testid="daily-new">+ {L('New game', 'لعبة جديدة')}</button>}
            {[['', 'All', 'الكل'], ...Object.entries(STATUS).map(([k, v]) => [k, v[0], v[1]])].map(([k, en, ar]) => <button key={k} type="button" onClick={() => setStatus(k)} className={`h-9 rounded-full border px-3 text-xs ${status === k ? 'bg-slate-900 text-white' : 'bg-white'}`}>{L(en, ar)}{k && !status ? ` (${counts[k] ?? 0})` : ''}</button>)}
          </div>
          {flagged > 0 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900" data-testid="daily-flagged">⚠️ {L(`${flagged} published game(s) need a second look`, `${flagged} لعبة منشورة محتاجة نظرة تانية`)}</p>}
          <ul className="space-y-2">{list.map((g) => <GameRow key={g.id} g={g} can={(x) => can('nova_daily', x)} busy={move.isPending} move={(v) => move.mutate(v)} onEdit={() => setF(formOf(g))} />)}
            {games.data && !games.data.games.length && <li className="rounded-2xl border bg-white p-6 text-center text-slate-500">{L('No games yet — make the first one from a template.', 'لسه مفيش ألعاب — اعمل أول واحدة من قالب.')}</li>}
          </ul>
        </section>
      )}

      {tab === 'games' && f && <GameMaker key={f.id ?? 'new'} start={f} onClose={() => setF(null)} onSaved={() => { setF(null); refresh() }} />}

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
          <div className="flex flex-wrap items-center gap-2 text-sm sm:col-span-2"><label className="inline-flex items-center gap-2"><input type="checkbox" disabled={!set.data?.canEdit} checked={s.trial.on} onChange={(e) => setSv({ ...s, trial: { ...s.trial, on: e.target.checked } })} data-testid="daily-trial-on" />{L('A new game must be tried by children first', 'اللعبة الجديدة لازم أطفال يجرّبوها الأول')}</label>
            {s.trial.on && <label className="inline-flex items-center gap-1">{L('how many children', 'كام طفل')}<input type="number" min={1} max={30} disabled={!set.data?.canEdit} value={s.trial.children} onChange={(e) => setSv({ ...s, trial: { ...s.trial, children: Number(e.target.value) } })} className="h-10 w-20 rounded-xl border px-2" /></label>}</div>
          {set.data?.canEdit && <button type="button" disabled={!sv || saveSet.isPending} onClick={() => saveSet.mutate()} className="h-10 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2" data-testid="daily-settings-save">{L('Save', 'احفظ')}</button>}
        </section>
      )}
    </div>
  )
}
