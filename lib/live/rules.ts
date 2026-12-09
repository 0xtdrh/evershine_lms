/**
 * Item 8-أ (owner 3/12) — the live classroom, pure rules. Tests: tests/live-class.test.ts.
 * The instructor opens today's lesson on the projector and drives it from his phone; students' devices follow the same step.
 * Joining: a signed-in student joins at once; a shared branch device = the class code + pick your name from the group, and the
 * instructor approves (so nobody joins from home in a classmate's name). A name is held by one device only.
 * Polling: every 3 seconds a tiny call (S225); the lesson content is loaded once at the start (S233).
 */

export const POLL_MS = 3000
export const CODE_LENGTH = 6

/** A 6-digit class code that does not start with 0 (easy to read on the projector). `rand` = 0..1. */
export function classCode(rand: () => number): string {
  let s = String(1 + Math.floor(rand() * 9))
  while (s.length < CODE_LENGTH) s += String(Math.floor(rand() * 10))
  return s
}
export const cleanCode = (raw: unknown) => String(raw ?? '').replace(/\D/g, '').slice(0, CODE_LENGTH)

/** The steps of a live lesson = the parts students may see, in order (instructor-only parts stay on the instructor's phone). */
export function liveSteps<T extends { id: string; order: number; audience: string }>(blocks: T[]): T[] {
  return [...blocks].filter((b) => b.audience !== 'INSTRUCTOR').sort((a, b) => a.order - b.order)
}
export const clampStep = (step: number, count: number) => (count <= 0 ? 0 : Math.min(Math.max(0, Math.round(step) || 0), count - 1))

/** A name on the projector list: first name + first letter of the family name (the list is shown to the class). */
export const shortName = (first: string, last: string) => `${first.trim()}${last.trim() ? ` ${last.trim()[0]}.` : ''}`

/** Can this device take this name? (one device per name; the same device may come back) */
/** security review 2 (9/12): a name taken on a device outside the classroom network (the projector's / remote's) is
 *  flagged for the instructor and left out of «let all in» — a classmate at home cannot be let in with the others. */
export function outsideRoom(join: { viaAccount: boolean; ip: string | null }, roomIps: string[]): boolean {
  return !join.viaAccount && roomIps.length > 0 && !!join.ip && join.ip !== 'unknown' && !roomIps.includes(join.ip)
}

/** Keep the last 5 classroom addresses (the projector / the instructor's remote), newest last. */
export function addRoomIp(list: unknown, ip: string | null): string[] | null {
  const now = Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : []
  if (!ip || ip === 'unknown' || now.includes(ip)) return null
  return [...now, ip.slice(0, 64)].slice(-5)
}

export function nameFree(existing: { deviceKey: string | null; viaAccount?: boolean } | null, deviceKey: string): boolean {
  if (existing?.viaAccount) return false // joined from the student's own account
  return !existing || !existing.deviceKey || existing.deviceKey === deviceKey
}

/** Minutes late (S179): joined after the class started, with 5 minutes grace. */
export function lateMinutes(startedAt: Date, joinedAt: Date, graceMin = 5): number {
  const m = Math.floor((joinedAt.getTime() - startedAt.getTime()) / 60_000)
  return m > graceMin ? m : 0
}

export type DeviceState = 'FOLLOWING' | 'BEHIND' | 'AWAY' | 'GONE' | 'WAITING'
/**
 * The wall of devices (S180): waiting for approval / gone (no call for 30 s) / away (the page is hidden: another app or tab)
 * / behind (on an older step — only when the instructor lets them move alone) / following.
 */
export function deviceState(j: { approved: boolean; lastSeenAt: Date; hidden: boolean; step: number | null }, now: Date, currentStep: number): DeviceState {
  if (!j.approved) return 'WAITING'
  if (now.getTime() - j.lastSeenAt.getTime() > 30_000) return 'GONE'
  if (j.hidden) return 'AWAY'
  if (j.step !== null && j.step < currentStep) return 'BEHIND'
  return 'FOLLOWING'
}

/** Attendance from the live class (owner: marked, the instructor confirms): joined + approved = present; the rest unchanged. */
export function attendanceFromLive(enrolments: { id: string; studentId: string }[], joined: { studentId: string; approved: boolean; late: number }[]) {
  const by = new Map(joined.filter((j) => j.approved).map((j) => [j.studentId, j]))
  return enrolments.map((e) => {
    const j = by.get(e.studentId)
    return { studentEnrollmentId: e.id, studentId: e.studentId, status: j ? (j.late ? 'LATE' : 'PRESENT') : 'ABSENT', late: j?.late ?? 0, joined: !!j }
  })
}
