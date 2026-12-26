/** S2636: two branches on one real day. Pure (tests/road.test.ts). The weekly rule is twoBranchesSameDay in ./work-hours.ts. */
import { toMin } from '@/lib/rooms/rules'

/** S2717: he is off that day (an approved absence: the whole day, or that very session). */
export const AWAY = '__away__'
const ROAD = '__road__'

export interface FarSession { label: string; time: string; minutes: number; /** minutes on the road; 0 = nobody wrote it */ road: number }

/** The session in another branch that leaves no time for the road (no road time written = not two branches the same day). */
export function roadClash(s: { time: string; minutes: number }, others: FarSession[]): FarSession | null {
  const a = toMin(s.time)
  return others.find((o) => {
    if (!o.road) return true
    const b = toMin(o.time)
    return (a <= b ? b - (a + s.minutes) : a - (b + o.minutes)) < o.road
  }) ?? null
}

export const roadText = (o: FarSession) => `${ROAD}${o.road}|${o.label}`
export const isRoad = (busy: string | null | undefined) => !!busy?.startsWith(ROAD)

/** The answer of busyOnDate() as «English · عربي». */
export function busyText(busy: string): string {
  if (busy === AWAY) return 'The instructor is off that day (approved absence) · المدرب واخد إجازة اليوم ده'
  if (isRoad(busy)) {
    const [road, ...rest] = busy.slice(ROAD.length).split('|'), label = rest.join('|')
    return Number(road)
      ? `The instructor is in another branch that day (${label}) and the ${road} min road does not fit · المدرب في فرع تاني اليوم ده (${label}) والوقت مايكفيش المشوار (${road} دقيقة)`
      : `The instructor is in another branch that day (${label}); write the road time between the two places if he can do both · المدرب في فرع تاني اليوم ده (${label})، ولو يقدر على الاتنين اكتب وقت المشوار بين المكانين`
  }
  return `The instructor already has another session at this time (${busy}) · المدرب عنده حصة تانية في نفس الوقت (${busy})`
}
