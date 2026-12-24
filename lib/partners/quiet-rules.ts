/**
 * S2409 + S1288 (owner 24/12, before launch): «the place is going quiet» — pure rule. One system with the partner health
 * (lib/partners/health*.ts): the health number shows it on the card; this makes ONE follow-up task for the person in charge.
 */
export interface QuietFacts {
  /** running groups at its places */
  activeGroups: number
  /** attendance % of the last 30 days / of the 30 days before (null = no sessions) */
  attendanceNow: number | null
  attendanceBefore: number | null
  /** students who joined a group at its places in the last 60 days */
  newStudents60: number
  /** days since the partner's first group (a young partner is never «quiet» on new students) */
  daysWorking: number
  /** S2489: the children's 😀 share (session marks) last 30 days / the 30 before (null = under 3 faces) */
  happyNow?: number | null
  happyBefore?: number | null
}
export interface QuietReason { key: 'ATTENDANCE_DROP' | 'NO_NEW_STUDENTS' | 'CHILDREN_LESS_HAPPY'; en: string; ar: string }

export const ATTENDANCE_DROP_POINTS = 15
export const HAPPY_DROP_POINTS = 20

/** Why this partner needs a call now ([] = fine). Only partners with running groups. */
export function quietReasons(f: QuietFacts): QuietReason[] {
  if (f.activeGroups <= 0) return []
  const out: QuietReason[] = []
  if (f.attendanceNow != null && f.attendanceBefore != null && f.attendanceBefore - f.attendanceNow >= ATTENDANCE_DROP_POINTS) {
    out.push({ key: 'ATTENDANCE_DROP', en: `attendance fell from ${f.attendanceBefore}% to ${f.attendanceNow}%`, ar: `الحضور نزل من ${f.attendanceBefore}% لـ ${f.attendanceNow}%` })
  }
  if (f.daysWorking >= 60 && f.newStudents60 === 0) out.push({ key: 'NO_NEW_STUDENTS', en: 'no new student in 2 months', ar: 'مفيش طالب جديد من شهرين' })
  if (f.happyNow != null && f.happyBefore != null && f.happyBefore - f.happyNow >= HAPPY_DROP_POINTS) out.push({ key: 'CHILDREN_LESS_HAPPY', en: `children who liked the sessions fell from ${f.happyBefore}% to ${f.happyNow}%`, ar: `الأطفال اللي الحصص عجبتهم نزلوا من ${f.happyBefore}% لـ ${f.happyNow}%` })
  return out
}
