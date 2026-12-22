'use client'

/** N2: the instructor's group in Nova Daily — who played this week and the group's skills (no ranking of children). */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { SKILL_NAMES, type Skill } from '@/lib/daily/rules'

type View = null | { children: { id: string; name: string; week: number; streak: number; last: string | null }[]; skills: { skill: string; children: number; level: number }[]; playedThisWeek: number; of: number; from: string; to: string }

export function DailyGroupView() {
  const [groupId, setGroupId] = useState('')
  const groups = useQuery({ queryKey: ['daily-groups'], queryFn: () => fetchApi<{ groups: { id: string; name: string }[] }>('/api/daily/group') })
  const view = useQuery({ queryKey: ['daily-group', groupId], queryFn: () => fetchApi<View>(`/api/daily/group?groupId=${groupId}`), enabled: !!groupId })
  const v = view.data
  return (
    <section className="space-y-3" data-testid="daily-group">
      <label className="block text-sm">{L('Group', 'الجروب')}
        <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" data-testid="daily-group-pick">
          <option value="">{L('Choose a group', 'اختار جروب')}</option>
          {(groups.data?.groups ?? []).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select></label>
      {groupId && view.isLoading && <p className="text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>}
      {groupId && view.data === null && <p className="text-sm text-amber-700">{L('Nova Daily is switched off for the children.', 'Nova Daily مقفول للأطفال.')}</p>}
      {v && (<>
        <p className="rounded-xl bg-indigo-50 p-3 text-sm" data-testid="daily-group-week">{L(`${v.playedThisWeek} of ${v.of} children played this week`, `${v.playedThisWeek} من ${v.of} طفل لعبوا الأسبوع ده`)} <span className="text-xs text-slate-500" dir="ltr">({v.from} → {v.to})</span></p>
        <ul className="divide-y rounded-2xl border bg-white text-sm">{v.children.map((c) => (
          <li key={c.id} className="flex items-center gap-2 p-3"><span className="flex-1 font-medium">{c.name}</span>
            <span className={`rounded-full px-2 text-xs ${c.week ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>{c.week ? L(`${c.week} days this week`, `${c.week} أيام الأسبوع ده`) : L('not this week', 'ملعبش الأسبوع ده')}</span>
            {c.streak > 1 && <span className="text-xs">🔥 {c.streak}</span>}</li>))}
          {!v.children.length && <li className="p-4 text-center text-slate-500">{L('No children in this group', 'مفيش أطفال في الجروب ده')}</li>}</ul>
        <h3 className="text-sm font-bold">{L('The group\'s skills (average level 1–4)', 'مهارات الجروب (متوسط المستوى من 1 لـ 4)')}</h3>
        <ul className="grid gap-2 sm:grid-cols-2">{v.skills.filter((x) => x.children).map((x) => (
          <li key={x.skill} className="rounded-xl border bg-white p-2 text-sm"><div className="flex justify-between"><span>{L(SKILL_NAMES[x.skill as Skill][0], SKILL_NAMES[x.skill as Skill][1])}</span><b dir="ltr">{x.level}</b></div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-indigo-500" style={{ width: `${(x.level / 4) * 100}%` }} /></div></li>))}</ul>
      </>)}
    </section>
  )
}
