/**
 * S1285 (owner 18/12) «the month in one minute»: ONE card for the parent — attendance, the skills that went up (with how many
 * things measured them = the evidence), the best project, the instructor's words and the next step. Pure (tests/month-card.test.ts);
 * built from the monthly report (lib/reports/student-reports.ts) so nothing new is stored. Never says «weak» to the family.
 */

export type CardInput = {
  stats: { sessions: number; present: number; late: number; absent: number; excused: number; pct: number | null }
  perfect?: boolean
  result?: { passed: boolean | null } | null
  lms?: {
    homework?: { due: number; handedInPct: number | null } | null
    stars?: number
    projects?: { titleEn: string; titleAr: string }[]
    quote?: { text: string } | null
    topPhrase?: { en: string; ar: string } | null
    skills?: { scores: { id: string; nameEn: string; nameAr: string; percent: number | null; items: number }[] } | null
  } | null
}

export type MonthCard = {
  attended: number; held: number; pct: number | null; perfect: boolean
  skills: { name: string; percent: number; evidence: number }[]
  project: string | null; words: string | null; stars: number
  next: { key: 'NEXT_LEVEL' | 'ATTENDANCE' | 'HOMEWORK' | 'PRACTISE' | 'KEEP_GOING'; text: string }
}

export function monthCard(r: CardInput, ar: boolean): MonthCard {
  const attended = r.stats.present + r.stats.late
  const held = r.stats.sessions
  const pct = r.stats.pct
  const scores = (r.lms?.skills?.scores ?? []).filter((s) => s.percent != null && s.items > 0)
  const skills = [...scores].sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0) || b.items - a.items).filter((s) => (s.percent ?? 0) >= 60).slice(0, 3)
    .map((s) => ({ name: ar ? s.nameAr || s.nameEn : s.nameEn, percent: Math.round(s.percent!), evidence: s.items }))
  const lowest = [...scores].sort((a, b) => (a.percent ?? 0) - (b.percent ?? 0))[0]
  const p = r.lms?.projects?.[0]
  const words = r.lms?.quote?.text ?? (r.lms?.topPhrase ? (ar ? r.lms.topPhrase.ar : r.lms.topPhrase.en) : null)
  const hw = r.lms?.homework
  let next: MonthCard['next']
  if (r.result?.passed) next = { key: 'NEXT_LEVEL', text: ar ? 'خلّص المستوى — جاهز للي بعده 🚀' : 'Level done — ready for the next one 🚀' }
  else if (pct != null && held >= 3 && pct < 75) next = { key: 'ATTENDANCE', text: ar ? 'الشهر الجاي: نحضر كل الحصص علشان مايفوتهوش جديد' : 'Next month: come to every lesson so nothing new is missed' }
  else if (hw && hw.due >= 2 && hw.handedInPct != null && hw.handedInPct < 60) next = { key: 'HOMEWORK', text: ar ? 'الشهر الجاي: يسلّم الواجبات — 10 دقايق في البيت بتفرق' : 'Next month: hand in the homework — 10 minutes at home make a difference' }
  else if (lowest && (lowest.percent ?? 100) < 50) next = { key: 'PRACTISE', text: ar ? `الشهر الجاي: نتمرّن أكتر على «${lowest.nameAr || lowest.nameEn}»` : `Next month: more practice on «${lowest.nameEn}»` }
  else next = { key: 'KEEP_GOING', text: ar ? 'يكمّل بنفس الحماس الشهر الجاي ✨' : 'Keep the same energy next month ✨' }
  return { attended, held, pct, perfect: !!r.perfect, skills, project: p ? (ar ? p.titleAr : p.titleEn) : null, words, stars: r.lms?.stars ?? 0, next }
}
