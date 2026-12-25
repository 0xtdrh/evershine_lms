/**
 * S2573: a group opened on Saturday 26/12 that meets on Fridays has its first session on 1/1 — the family read «starts 26 December»
 * and would have come on a day with nobody there. Pure: the first day on or after the start that the group really meets.
 */
export function firstMeetingDay(startDate: string, slots: { dayOfWeek: number }[]): string {
  const day = startDate.slice(0, 10)
  const days = new Set(slots.map((s) => s.dayOfWeek))
  if (!days.size || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return day
  for (let i = 0; i < 7; i++) {
    const d = new Date(Date.parse(`${day}T00:00:00Z`) + i * 86_400_000)
    if (days.has(d.getUTCDay())) return d.toISOString().slice(0, 10)
  }
  return day
}
