/**
 * G2 (docs/design-G2.md) — PURE: challenges (weekly / family / group vs group / the instructor's), progress from Nova points,
 * teams inside a group that change every month (S1594), the group race in a branch (S1595: groups, never children — average
 * per child so a small group is not behind).
 */
import { realDay } from '@/lib/validation/day'
import { z } from 'zod'
import { rng, shuffle } from '@/lib/daily/rules'

export const CH_KINDS = ['WEEKLY', 'FAMILY', 'GROUPS', 'TEACHER'] as const
/** S2082 (owner 22/12 «تحدي العيلة وقفها»): kinds that are switched off — no new ones, hidden from families, no new «we did it».
 *  FAMILY stays in CH_KINDS so old rows still read; its ready items stay in READY_CHALLENGES so the indices do not move. */
export const STOPPED_KINDS: readonly string[] = ['FAMILY']
export const kindStopped = (k: string) => STOPPED_KINDS.includes(k)
export const METRICS = ['ATTENDANCE', 'HOMEWORK', 'XP', 'STARS', 'DAILY', 'CLAIM'] as const
export type Metric = (typeof METRICS)[number]
/** which Nova sources a metric counts (CLAIM = the family / child says «done», a person approves) */
export const METRIC_SOURCES: Record<Exclude<Metric, 'CLAIM'>, { sources: string[]; sum: 'count' | 'xp' }> = {
  ATTENDANCE: { sources: ['ATTENDANCE'], sum: 'count' }, HOMEWORK: { sources: ['HOMEWORK_SUBMIT'], sum: 'count' },
  XP: { sources: [], sum: 'xp' }, STARS: { sources: ['STAR', 'HELPER', 'PROJECT'], sum: 'count' }, DAILY: { sources: ['DAILY'], sum: 'count' },
}

const day = realDay()
export const challengeSchema = z.object({
  kind: z.enum(CH_KINDS),
  titleAr: z.string().trim().min(2).max(120), titleEn: z.string().trim().max(120).default(''),
  descAr: z.string().trim().max(600).default(''), descEn: z.string().trim().max(600).default(''),
  metric: z.enum(METRICS), target: z.number().int().min(1).max(100000),
  scope: z.enum(['COMPANY', 'CAMPUS', 'GROUP']), scopeId: z.string().max(191).default('ALL'),
  fromDate: day, toDate: day, rewardXp: z.number().int().min(0).max(1000).default(50),
}).refine((c) => c.fromDate <= c.toDate, { message: 'The end is before the start · النهاية قبل البداية' })
  .refine((c) => !kindStopped(c.kind), { message: 'Family challenges are stopped · تحديات العيلة متوقفة' })
export type ChallengeInput = z.infer<typeof challengeSchema>

/** S1573: 10 ready challenges (the manager only switches them on, dates = this week). S2082: the FAMILY ones (5–7) are stopped — kept so the
 *  numbers of the others do not move; `readyList()` gives the ones that may start, each with its number. */
export const READY_CHALLENGES: Omit<ChallengeInput, 'fromDate' | 'toDate' | 'scope' | 'scopeId'>[] = [
  { kind: 'WEEKLY', titleAr: 'أسبوع من غير غياب', titleEn: 'A week with no absence', descAr: 'احضر كل حصص الأسبوع', descEn: 'Attend every session this week', metric: 'ATTENDANCE', target: 2, rewardXp: 40 },
  { kind: 'WEEKLY', titleAr: 'بطل الواجبات', titleEn: 'Homework hero', descAr: 'سلّم واجبين الأسبوع ده', descEn: 'Hand in two homeworks this week', metric: 'HOMEWORK', target: 2, rewardXp: 40 },
  { kind: 'WEEKLY', titleAr: '200 نقطة', titleEn: '200 points', descAr: 'اجمع 200 نقطة نوفا الأسبوع ده', descEn: 'Collect 200 Nova points this week', metric: 'XP', target: 200, rewardXp: 50 },
  { kind: 'WEEKLY', titleAr: 'جيم المخ 5 أيام', titleEn: 'Brain gym 5 days', descAr: 'العب جيم المخ 5 أيام', descEn: 'Play the brain gym on 5 days', metric: 'DAILY', target: 5, rewardXp: 40 },
  { kind: 'WEEKLY', titleAr: 'نجم الأسبوع', titleEn: 'Star of the week', descAr: 'خد نجمة أو «ساعد زميله» من المدرب', descEn: 'Get a star or «helped a friend» from the instructor', metric: 'STARS', target: 1, rewardXp: 30 },
  { kind: 'FAMILY', titleAr: 'اعمل روبوت من الكرتون مع بابا أو ماما', titleEn: 'Build a cardboard robot with a parent', descAr: 'صوّروه واكتبوا اسمه', descEn: 'Take a photo and name it', metric: 'CLAIM', target: 1, rewardXp: 60 },
  { kind: 'FAMILY', titleAr: 'علّم حد في البيت حاجة اتعلمتها', titleEn: 'Teach someone at home', descAr: 'اشرح لحد من العيلة حاجة من الحصة', descEn: 'Explain something from class to someone at home', metric: 'CLAIM', target: 1, rewardXp: 50 },
  { kind: 'FAMILY', titleAr: 'خوارزمية الفطار', titleEn: 'The breakfast algorithm', descAr: 'اكتبوا خطوات عمل السندوتش بالترتيب', descEn: 'Write the steps of making a sandwich in order', metric: 'CLAIM', target: 1, rewardXp: 40 },
  { kind: 'GROUPS', titleAr: 'سباق الجروبات', titleEn: 'The groups race', descAr: 'أعلى متوسط نقط لكل طفل في الفرع', descEn: 'Highest average points per child in the branch', metric: 'XP', target: 300, rewardXp: 60 },
  { kind: 'TEACHER', titleAr: 'تحدي المدرب', titleEn: 'The instructor\'s challenge', descAr: 'المدرب بيحدد المهمة في الحصة', descEn: 'The instructor sets the task in class', metric: 'CLAIM', target: 1, rewardXp: 40 },
]
/** S2082: the ready challenges that may start, each with its number in READY_CHALLENGES (what `startReady` takes) */
export const readyList = () => READY_CHALLENGES.map((r, i) => ({ ...r, i })).filter((r) => !kindStopped(r.kind))

/** a child's progress (0..target) from its Nova rows inside the dates */
export function progressOf(metric: Metric, rows: { source: string; xp: number; day: string }[], from: string, to: string): number {
  if (metric === 'CLAIM') return 0
  const m = METRIC_SOURCES[metric]
  const inside = rows.filter((r) => r.day >= from && r.day <= to && (!m.sources.length || m.sources.includes(r.source)))
  if (metric === 'DAILY') return new Set(inside.map((r) => r.day)).size
  return m.sum === 'xp' ? inside.reduce((s, r) => s + r.xp, 0) : inside.length
}

export const TEAM_NAMES: [string, string][] = [['الصقور', 'Falcons'], ['النجوم', 'Stars'], ['الصواريخ', 'Rockets'], ['المخترعين', 'Inventors'], ['الروبوتات', 'Robots'], ['البرق', 'Lightning']]
/** S1594: teams for a month — the same month gives the same teams; a new month mixes everybody again; sizes differ by 1 at most */
export function makeTeams(studentIds: string[], groupId: string, ym: string, size: number): { name: [string, string]; members: string[] }[] {
  const ids = [...new Set(studentIds)].sort()
  if (ids.length < 2) return ids.length ? [{ name: TEAM_NAMES[0], members: ids }] : []
  const n = Math.max(2, Math.min(TEAM_NAMES.length, Math.round(ids.length / Math.max(2, size))))
  const mixed = shuffle(ids, rng(`${groupId}:${ym}`))
  const teams = Array.from({ length: n }, (_, i) => ({ name: TEAM_NAMES[i], members: [] as string[] }))
  mixed.forEach((id, i) => teams[i % n].members.push(id))
  return teams
}
/** a team's / a group's score = points per child (fair to small teams) */
export const perChild = (total: number, members: number) => (members ? Math.round(total / members) : 0)

/** S1595: groups in a branch, best average first — rank + «points to the next one», never a child's name */
export function groupsRace(rows: { groupId: string; name: string; children: number; xp: number }[]) {
  const scored = rows.filter((r) => r.children > 0).map((r) => ({ ...r, avg: perChild(r.xp, r.children) })).sort((a, b) => b.avg - a.avg || a.name.localeCompare(b.name))
  return scored.map((r, i) => ({ ...r, place: i + 1, toNext: i ? scored[i - 1].avg - r.avg : 0 }))
}

/** monday..sunday? Egypt: the week starts on SATURDAY — the default dates of a ready weekly challenge */
export function thisWeek(today: string): { from: string; to: string } {
  const d = new Date(`${today}T00:00:00Z`)
  const back = (d.getUTCDay() + 1) % 7 // Saturday = 0
  const from = new Date(d); from.setUTCDate(d.getUTCDate() - back)
  const to = new Date(from); to.setUTCDate(from.getUTCDate() + 6)
  return { from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10) }
}
