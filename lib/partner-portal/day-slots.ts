import { slotsOnDate as weeklySlotsOnDate } from '@/lib/groups/calendar-exceptions'
/**
 * The sessions a group really has ON that date: `slotsOnDate` gives the week's times that apply on the date (normal or
 * temporary), so the weekday still has to match — without this every group showed a session every day.
 */
export async function slotsOnDate(groups: { id: string; campusId: string; scheduleSlots: unknown }[], date: string) {
  const week = await weeklySlotsOnDate(groups, date)
  const dow = new Date(`${date}T00:00:00.000Z`).getUTCDay()
  return new Map([...week].map(([id, slots]) => [id, slots.filter((x) => x.dayOfWeek === dow).sort((a, b) => a.time.localeCompare(b.time))]))
}
