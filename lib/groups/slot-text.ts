/**
 * S66 (owner 28/11): a group's weekly times in a few words — «يوميًا 4:00 م», «السبت والاتنين 5:00 م» — instead of
 * seven «day time» pairs. Pure; the caller passes the day-name function of the screen's language (tests/slot-text.test.ts).
 */

export interface Slot { dayOfWeek: number; time: string }

const ORDER = [6, 0, 1, 2, 3, 4, 5] // Saturday first, like the Egyptian week

export function time12(t: string, ar: boolean): string {
  const [h, m] = t.split(':').map(Number)
  if (!Number.isFinite(h)) return t
  const hh = ((h + 11) % 12) + 1
  return `${hh}:${String(m || 0).padStart(2, '0')} ${h >= 12 ? (ar ? 'م' : 'pm') : (ar ? 'ص' : 'am')}`
}

export function compactSlots(slots: Slot[] | null | undefined, dayName: (i: number) => string, ar: boolean): string {
  const list = (slots ?? []).filter((s) => s && Number.isInteger(s.dayOfWeek) && typeof s.time === 'string')
  if (!list.length) return ''
  const byTime = new Map<string, number[]>()
  for (const s of list) byTime.set(s.time, [...new Set([...(byTime.get(s.time) ?? []), s.dayOfWeek])])
  const and = ar ? ' و' : ' & '
  return [...byTime.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([t, days]) => {
      const sorted = [...days].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
      const label = sorted.length === 7 ? (ar ? 'يوميًا' : 'Every day') : sorted.map(dayName).join(sorted.length === 2 ? and : (ar ? '، ' : ', '))
      return `${label} ${time12(t, ar)}`
    })
    .join(' · ')
}
