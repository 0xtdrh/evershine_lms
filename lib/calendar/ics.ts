/**
 * S641 / fix batch 22/12 (ease item «the sessions in the phone calendar»): a family's coming sessions as an iCalendar feed. The
 * phone (Google Calendar / Apple Calendar) subscribes to ONE private link and refreshes it by itself, so a holiday, a cancelled
 * session or a new time shows there without the family doing anything. Pure: no database here (tests/ics.test.ts).
 */
import { createHmac } from 'crypto'
import { cairoDateTimeToUtc } from '@/lib/dates/cairo'

export interface IcsEvent {
  uid: string
  date: string // YYYY-MM-DD (Cairo)
  time: string // HH:MM (Cairo)
  minutes: number
  title: string
  description?: string
  location?: string
  cancelled?: boolean
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
/** RFC 5545: escape , ; \ and new lines; lines longer than 75 octets are folded */
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
function fold(line: string): string {
  const bytes = Buffer.from(line, 'utf8')
  if (bytes.length <= 75) return line
  const out: string[] = []
  let cur = ''
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch, 'utf8') > (out.length ? 74 : 75)) { out.push(cur); cur = ch } else cur += ch
  }
  if (cur) out.push(cur)
  return out.join('\r\n ')
}

export function buildIcs(calName: string, events: IcsEvent[], now: Date = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TechNova//Sessions//AR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(calName)}`, 'X-WR-TIMEZONE:Africa/Cairo', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H']
  for (const e of events) {
    const start = cairoDateTimeToUtc(e.date, e.time)
    const end = new Date(start.getTime() + Math.max(15, e.minutes) * 60_000)
    lines.push('BEGIN:VEVENT', `UID:${e.uid}@technova`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`,
      `SUMMARY:${esc(e.cancelled ? `❌ ${e.title}` : e.title)}`, ...(e.description ? [`DESCRIPTION:${esc(e.description)}`] : []),
      ...(e.location ? [`LOCATION:${esc(e.location)}`] : []), `STATUS:${e.cancelled ? 'CANCELLED' : 'CONFIRMED'}`,
      // a reminder 1 hour before (the phone shows it like any meeting)
      ...(e.cancelled ? [] : ['BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, 'END:VALARM']),
      'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

/** The private link: «<guardianId>.<signature>». Nobody can guess another family's link; a new secret = new links. */
export function calendarToken(guardianId: string, secret: string): string {
  return `${guardianId}.${createHmac('sha256', secret).update(`ics:${guardianId}`).digest('base64url').slice(0, 24)}`
}
export function readCalendarToken(token: string, secret: string): string | null {
  const id = token.replace(/\.ics$/, '').split('.')[0]
  if (!id || calendarToken(id, secret) !== token.replace(/\.ics$/, '')) return null
  return id
}
