'use client'

/** One game in the library: what it is, how children do in it (S1924), and the next step (review → try on a group S1921 → publish). */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { FLAG_TEXT, type GameFlag } from '@/lib/daily/review-rules'
import { SKILL_NAMES, type Skill, type Template } from '@/lib/daily/rules'
import { TEMPLATE_INFO } from './form'

export type Game = {
  id: string; template: Template; titleAr: string; titleEn: string; data: Record<string, unknown>; skill: Skill; ageMin: number; ageMax: number; difficulty: number; status: string; reviewNote: string | null; plays30: number; pct30: number | null
  imageId: string | null; voiceId: string | null; trialGroup: string | null; tried: number; trialLeft: number
  health: { opened: number; played: number; leftPct: number | null; solvedPct: number | null; avgSeconds: number | null; flag: GameFlag | null }
}
export const STATUS: Record<string, [string, string, string]> = {
  DRAFT: ['Draft', 'مسودة', 'bg-slate-100 text-slate-700'], REVIEW: ['In review', 'في المراجعة', 'bg-amber-100 text-amber-800'], TRIAL: ['On trial', 'بتتجرّب', 'bg-sky-100 text-sky-800'],
  PUBLISHED: ['Published', 'منشورة', 'bg-emerald-100 text-emerald-800'], ARCHIVED: ['Archived', 'متأرشفة', 'bg-slate-200 text-slate-500'],
}
export type Move = { id: string; status?: string; copy?: boolean; reviewed?: boolean; groupId?: string }
const b = 'min-h-10 rounded-lg border px-3 text-xs'

export function GameRow({ g, can, onEdit, move, busy }: { g: Game; can: (a: 'create' | 'approve') => boolean; onEdit: () => void; move: (v: Move) => void; busy: boolean }) {
  const [trying, setTrying] = useState(false)
  const [group, setGroup] = useState('')
  const { data: groups } = useQuery({ queryKey: ['groups-list-active'], queryFn: () => fetchApi<{ id: string; label?: string; className: string; sectionName: string | null }[]>('/api/groups?status=ACTIVE&kind=ALL'), enabled: trying })
  const h = g.health, st = STATUS[g.status], i = TEMPLATE_INFO[g.template]
  return (
    <li className={`rounded-2xl border bg-white p-3 ${h.flag ? 'border-amber-400' : ''}`} data-testid="daily-row">
      <div className="flex flex-wrap items-center gap-2"><span className="text-xl" aria-hidden>{i.icon}</span><b className="flex-1">{L(g.titleEn || g.titleAr, g.titleAr)}</b><span className={`rounded-full px-2 py-0.5 text-xs ${st?.[2]}`}>{L(st?.[0] ?? g.status, st?.[1] ?? g.status)}</span></div>
      <p className="mt-1 text-xs text-slate-500">{L(i.name[0], i.name[1])} · {L(SKILL_NAMES[g.skill]?.[0] ?? g.skill, SKILL_NAMES[g.skill]?.[1] ?? g.skill)} · {L(`age ${g.ageMin}–${g.ageMax}`, `سن ${g.ageMin}–${g.ageMax}`)} · {L(`difficulty ${g.difficulty}`, `صعوبة ${g.difficulty}`)}{g.voiceId ? ' · 🔊' : ''}{g.imageId ? ' · 🖼️' : ''}</p>
      {h.played > 0 && <p className="mt-1 text-xs text-slate-600" data-testid="daily-health">{L(`${h.played} plays · ${h.solvedPct}% solved it${h.leftPct ? ` · ${h.leftPct}% opened and left` : ''} · about ${h.avgSeconds ?? 0} s (30 days)`, `${h.played} لعبة · ${h.solvedPct}% حلّوها${h.leftPct ? ` · ${h.leftPct}% فتحوها وسابوها` : ''} · حوالي ${h.avgSeconds ?? 0} ثانية (30 يوم)`)}</p>}
      {h.flag && <div className="mt-2 rounded-xl bg-amber-50 p-2 text-xs text-amber-900" data-testid="daily-flag"><b>⚠️ {L(FLAG_TEXT[h.flag][0], FLAG_TEXT[h.flag][1])}</b><p>{L('Make an easier copy and archive this one, or keep it if you are sure.', 'اعمل نسخة أسهل وأرشف دي، أو سيبها لو متأكد منها.')}</p>
        {can('approve') && <button type="button" disabled={busy} onClick={() => move({ id: g.id, reviewed: true })} className={`${b} mt-2 border-amber-300 bg-white`} data-testid="daily-keep">{L('I checked it — keep it', 'راجعتها — سيبها')}</button>}</div>}
      {g.status === 'TRIAL' && <p className="mt-2 rounded-xl bg-sky-50 p-2 text-xs text-sky-900" data-testid="daily-trial">🧪 {L(`${g.trialGroup ?? 'The group'} is trying it: ${g.tried} children so far`, `${g.trialGroup ?? 'الجروب'} بيجرّبها: ${g.tried} أطفال لحد دلوقتي`)}{g.trialLeft > 0 ? L(` — ${g.trialLeft} more before it can be published`, ` — فاضل ${g.trialLeft} قبل النشر`) : ''}</p>}
      {g.reviewNote && <p className="mt-1 text-xs text-amber-800">📝 {g.reviewNote}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {g.status === 'DRAFT' && can('create') && <><button type="button" onClick={onEdit} className={b}>{L('Edit', 'تعديل')}</button><button type="button" disabled={busy} onClick={() => move({ id: g.id, status: 'REVIEW' })} className={b} data-testid="daily-to-review">{L('Send for review', 'ابعت للمراجعة')}</button></>}
        {['REVIEW', 'TRIAL'].includes(g.status) && can('approve') && <button type="button" disabled={busy || g.trialLeft > 0} onClick={() => move({ id: g.id, status: 'PUBLISHED' })} className={`${b} border-emerald-600 bg-emerald-600 text-white disabled:opacity-40`} data-testid="daily-publish">{L('Publish', 'انشر')}</button>}
        {g.status === 'REVIEW' && can('approve') && <button type="button" onClick={() => setTrying(!trying)} className={b} data-testid="daily-try">🧪 {L('Try it on a group first', 'جرّبها على جروب الأول')}</button>}
        {['REVIEW', 'TRIAL'].includes(g.status) && can('approve') && <button type="button" disabled={busy} onClick={() => move({ id: g.id, status: 'DRAFT' })} className={b}>{L('Back to draft', 'رجّعها مسودة')}</button>}
        {g.status === 'PUBLISHED' && can('approve') && <button type="button" disabled={busy} onClick={() => move({ id: g.id, status: 'ARCHIVED' })} className={b}>{L('Archive', 'أرشفة')}</button>}
        {can('create') && <button type="button" disabled={busy} onClick={() => move({ id: g.id, copy: true })} className={b}>{L('Copy', 'نسخة')}</button>}
      </div>
      {trying && g.status === 'REVIEW' && <div className="mt-2 flex flex-wrap gap-2">
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label={L('Group', 'الجروب')} className="h-11 flex-1 rounded-xl border px-2 text-sm" data-testid="daily-try-group"><option value="">{L('Which group?', 'أنهي جروب؟')}</option>{(groups ?? []).map((x) => <option key={x.id} value={x.id}>{x.label ?? [x.className, x.sectionName].filter(Boolean).join(' ')}</option>)}</select>
        <button type="button" disabled={!group || busy} onClick={() => move({ id: g.id, status: 'TRIAL', groupId: group })} className="h-11 rounded-xl bg-sky-600 px-4 text-sm font-bold text-white disabled:opacity-40" data-testid="daily-try-go">{L('Start', 'ابدأ')}</button></div>}
    </li>
  )
}
