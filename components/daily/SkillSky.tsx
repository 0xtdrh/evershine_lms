'use client'

/** N4 S2021: «the skills sky» — one star per thinking skill that shines more as the skill grows (the child against itself only). + the quiet switch (S2011). */
import { useEffect, useState } from 'react'
import { L } from '@/lib/i18n/client'
import { SKILL_NAMES, type Skill } from '@/lib/daily/rules'
import { isQuiet, lessMotion, setQuiet } from '@/lib/daily/feel'

const SPOTS: [number, number][] = [[12, 30], [30, 14], [48, 34], [66, 12], [86, 28], [20, 62], [40, 78], [58, 58], [76, 76], [92, 56]]

export function SkillSky({ skills }: { skills: { skill: Skill; level: number; played: number }[] }) {
  const [still] = useState(() => (typeof window !== 'undefined' ? lessMotion() : true))
  return (
    <div className="relative mb-3 h-36 overflow-hidden rounded-2xl bg-gradient-to-b from-indigo-950 to-indigo-800" role="img" aria-label={L('My skills sky', 'سما مهاراتي')} data-testid="skill-sky">
      {skills.slice(0, SPOTS.length).map((s, i) => {
        const [x, y] = SPOTS[i]
        const size = 10 + s.level * 5
        return (
          <span key={s.skill} title={L(SKILL_NAMES[s.skill][0], SKILL_NAMES[s.skill][1])} className={`absolute -translate-x-1/2 -translate-y-1/2 select-none ${!still && s.level > 0 ? 'animate-pulse' : ''}`} style={{ left: `${x}%`, top: `${y}%`, fontSize: size, opacity: s.played ? 0.35 + s.level * 0.16 : 0.18, animationDelay: `${i * 0.3}s` }}>⭐</span>
        )
      })}
      <p className="absolute bottom-1 start-2 text-[10px] text-indigo-200">{L('Each star = a skill. It shines more as you grow.', 'كل نجمة = مهارة. بتنوّر أكتر كل ما تقوى.')}</p>
    </div>
  )
}

export function QuietSwitch() {
  const [q, setQ] = useState(false)
  useEffect(() => setQ(isQuiet()), [])
  return (
    <label className="flex items-center justify-center gap-2 text-xs text-slate-500">
      <input type="checkbox" checked={q} onChange={(e) => { setQuiet(e.target.checked); setQ(e.target.checked) }} data-testid="daily-quiet" />
      {L('No sound or buzz', 'من غير صوت ولا اهتزاز')}
    </label>
  )
}
